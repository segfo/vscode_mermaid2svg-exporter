import * as vscode from "vscode";
import * as crypto from "crypto";
import * as fs from "fs";
import type {
  Renderer,
  RenderOptions,
  RenderRequest,
  WebviewMessage,
} from "./Renderer";
import { RenderQueue } from "./RenderQueue";
import { hashContent } from "../util/hash";
import { optimizeSvg } from "../svg/optimizeSvg";
import { patchSvg } from "../svg/patchSvg";

export class WebviewRenderer implements Renderer {
  private panel: vscode.WebviewPanel | null = null;
  private queue = new RenderQueue();
  private cache = new Map<string, string>();
  private pendingRequests = new Map<
    string,
    { resolve: (svg: string) => void; reject: (err: Error) => void }
  >();
  private messageDisposable: vscode.Disposable | null = null;
  private readonly extensionUri: vscode.Uri;

  constructor(extensionUri: vscode.Uri) {
    this.extensionUri = extensionUri;
  }

  private generateNonce(): string {
    return crypto.randomBytes(16).toString("base64url");
  }

  private getOrCreatePanel(): vscode.WebviewPanel {
    if (this.panel) return this.panel;

    const panel = vscode.window.createWebviewPanel(
      "mermaidSvgRenderer",
      "Mermaid Renderer",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(this.extensionUri, "dist", "webview"),
        ],
      }
    );

    const nonce = this.generateNonce();
    const rendererUri = panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "dist", "webview", "renderer.js")
    );

    const htmlTemplatePath = vscode.Uri.joinPath(
      this.extensionUri,
      "dist",
      "webview",
      "renderer.html"
    ).fsPath;

    let html = fs.readFileSync(htmlTemplatePath, "utf8");
    html = html
      .replace(/__NONCE__/g, nonce)
      .replace(/__RENDERER_URI__/g, rendererUri.toString());

    panel.webview.html = html;

    this.messageDisposable = panel.webview.onDidReceiveMessage(
      (message: WebviewMessage) => {
        const pending = this.pendingRequests.get(message.requestId);
        if (!pending) return;
        this.pendingRequests.delete(message.requestId);

        if (message.type === "renderError") {
          pending.reject(new Error(message.error));
        } else {
          pending.resolve(message.svg);
        }
      }
    );

    panel.onDidDispose(() => {
      this.panel = null;
      this.messageDisposable?.dispose();
      this.messageDisposable = null;
      for (const [, handlers] of this.pendingRequests) {
        handlers.reject(new Error("Webview was disposed before render completed"));
      }
      this.pendingRequests.clear();
    });

    this.panel = panel;
    return panel;
  }

  async render(code: string, options: RenderOptions): Promise<string> {
    const cacheKey = hashContent(code, options.theme);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    return this.queue.enqueue(() => this.renderOne(code, options, cacheKey));
  }

  private async renderOne(
    code: string,
    options: RenderOptions,
    cacheKey: string
  ): Promise<string> {
    const panel = this.getOrCreatePanel();
    const requestId = crypto.randomUUID();

    const renderPromise = new Promise<string>((resolve, reject) => {
      this.pendingRequests.set(requestId, { resolve, reject });
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error(`Render timed out after ${options.timeout}ms`));
      }, options.timeout);
    });

    const request: RenderRequest = {
      type: "render",
      requestId,
      code,
      theme: options.theme,
    };

    panel.webview.postMessage(request);

    let svg = await Promise.race([renderPromise, timeoutPromise]);
    svg = patchSvg(svg);
    if (options.optimizeSvg) {
      svg = optimizeSvg(svg);
    }

    this.cache.set(cacheKey, svg);
    return svg;
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = null;
    this.messageDisposable?.dispose();
    this.messageDisposable = null;
    this.cache.clear();
  }
}
