import * as vscode from "vscode";
import * as crypto from "crypto";
import * as fs from "fs";
import type {
  FailedBlock,
  Renderer,
  RenderOptions,
  RenderRequest,
  StatusMessage,
  WebviewMessage,
} from "./Renderer";
import { RenderQueue } from "./RenderQueue";
import { hashContent } from "../util/hash";
import { optimizeSvg } from "../svg/optimizeSvg";
import { patchSvg } from "../svg/patchSvg";

// Upper bound for the webview to load renderer.js and send "ready".
// Without it, a webview that never loads would block the render queue forever.
const READY_TIMEOUT_MS = 30000;

// Only a missing reply is retried; mermaid errors and disposal are not.
class RenderTimeoutError extends Error {}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  onTimeout: () => Error
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export class WebviewRenderer implements Renderer {
  private panel: vscode.WebviewPanel | null = null;
  // Resolves when the current panel's webview can receive render requests
  private ready: Promise<void> | null = null;
  private latestStatus: StatusMessage | null = null;
  private queue = new RenderQueue();
  private cache = new Map<string, string>();
  private pendingRequests = new Map<
    string,
    { resolve: (svg: string) => void; reject: (err: Error) => void }
  >();
  private messageDisposable: vscode.Disposable | null = null;
  private readonly extensionUri: vscode.Uri;
  private readonly log: vscode.LogOutputChannel;

  constructor(extensionUri: vscode.Uri) {
    this.extensionUri = extensionUri;
    this.log = vscode.window.createOutputChannel("Mermaid SVG Exporter", {
      log: true,
    });
  }

  private generateNonce(): string {
    return crypto.randomBytes(16).toString("base64url");
  }

  private getOrCreatePanel(): { panel: vscode.WebviewPanel; ready: Promise<void> } {
    if (this.panel && this.ready) return { panel: this.panel, ready: this.ready };

    const panel = vscode.window.createWebviewPanel(
      "mermaidSvgRenderer",
      "Mermaid SVG Exporter",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(this.extensionUri, "dist", "webview"),
        ],
      }
    );

    let resolveReady!: () => void;
    let rejectReady!: (err: Error) => void;
    const ready = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    // Disposal may reject this while no render is waiting on it
    ready.catch(() => undefined);
    // Replace "Webview準備中" with the status given while the tab was loading or closed
    ready.then(
      () => {
        if (this.panel === panel && this.latestStatus) {
          panel.webview.postMessage(this.latestStatus);
        }
      },
      () => undefined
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
        if (message.type === "ready") {
          resolveReady();
          return;
        }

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
      this.ready = null;
      rejectReady(new Error("Webview was disposed before it became ready"));
      this.messageDisposable?.dispose();
      this.messageDisposable = null;
      for (const [, handlers] of this.pendingRequests) {
        handlers.reject(new Error("Webview was disposed before render completed"));
      }
      this.pendingRequests.clear();
    });

    this.panel = panel;
    this.ready = ready;
    return { panel, ready };
  }

  async render(code: string, options: RenderOptions): Promise<string> {
    const cacheKey = hashContent(code, options.theme);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    return this.queue.enqueue(() => this.renderWithRetry(code, options, cacheKey));
  }

  // done = blocks already processed (succeeded or failed) out of total
  showProgress(title: string, done: number, total: number): void {
    this.showStatus({ type: "status", state: "exporting", title, done, total });
  }

  showResult(title: string, failures: FailedBlock[]): void {
    // The time tells a repeated identical run apart from the previous one
    const time = `（${new Date().toLocaleTimeString("ja-JP")}）`;
    this.showStatus({ type: "status", state: "finished", title: title + time, failures });
  }

  // The tab is not opened just to show a status. A status given while the tab
  // is closed is shown once the next render opens it (see getOrCreatePanel).
  private showStatus(status: StatusMessage): void {
    this.latestStatus = status;
    const { panel, ready } = this;
    if (!panel || !ready) return;
    // Like render requests, a status posted before "ready" would be lost
    ready.then(
      () => {
        if (this.panel === panel && this.latestStatus === status) {
          panel.webview.postMessage(status);
        }
      },
      () => undefined
    );
  }

  private async renderWithRetry(
    code: string,
    options: RenderOptions,
    cacheKey: string
  ): Promise<string> {
    try {
      return await this.renderOne(code, options, cacheKey);
    } catch (err) {
      if (!(err instanceof RenderTimeoutError)) throw err;
      // Not expected once the ready handshake is in place. Logged so that an
      // unknown cause of lost replies stays visible instead of being masked.
      const firstLine = code.split("\n", 1)[0];
      this.log.warn(`${err.message}; retrying once. Diagram: ${firstLine}`);
      return this.renderOne(code, options, cacheKey);
    }
  }

  private async renderOne(
    code: string,
    options: RenderOptions,
    cacheKey: string
  ): Promise<string> {
    const { panel, ready } = this.getOrCreatePanel();
    // Start the render timeout only after the webview is listening, so
    // webview load time does not count against it
    await withTimeout(
      ready,
      READY_TIMEOUT_MS,
      () =>
        new Error(`Renderer webview did not become ready within ${READY_TIMEOUT_MS}ms`)
    );

    const requestId = crypto.randomUUID();

    const renderPromise = new Promise<string>((resolve, reject) => {
      this.pendingRequests.set(requestId, { resolve, reject });
    });

    const request: RenderRequest = {
      type: "render",
      requestId,
      code,
      theme: options.theme,
    };

    panel.webview.postMessage(request);

    let svg = await withTimeout(renderPromise, options.timeout, () => {
      this.pendingRequests.delete(requestId);
      return new RenderTimeoutError(`Render timed out after ${options.timeout}ms`);
    });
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
    this.ready = null;
    this.messageDisposable?.dispose();
    this.messageDisposable = null;
    this.cache.clear();
    this.log.dispose();
  }
}
