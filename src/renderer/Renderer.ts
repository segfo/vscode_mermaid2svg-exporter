export type MermaidTheme = "default" | "dark" | "forest" | "neutral";

export interface RenderOptions {
  theme: MermaidTheme;
  optimizeSvg: boolean;
  timeout: number;
}

export interface RenderRequest {
  type: "render";
  requestId: string;
  code: string;
  theme: MermaidTheme;
}

// One row of the failure table shown in the renderer tab
export interface FailedBlock {
  block: number;
  // 1-based line of the ```mermaid fence in the Markdown
  line: number;
  stage: "描画" | "書き込み";
  reason: string;
}

// Status shown in the renderer tab. "Webview準備中" is written in renderer.html
// itself, since nothing can be delivered before the webview is ready.
export type StatusMessage =
  | { type: "status"; state: "exporting"; title: string; done: number; total: number }
  | { type: "status"; state: "finished"; title: string; failures: FailedBlock[] };

export type ExtensionMessage = RenderRequest | StatusMessage;

export interface RenderResponse {
  type: "rendered";
  requestId: string;
  svg: string;
}

export interface RenderErrorResponse {
  type: "renderError";
  requestId: string;
  error: string;
}

// Sent once by the webview after its message listener is registered
export interface ReadyMessage {
  type: "ready";
}

export type WebviewMessage = RenderResponse | RenderErrorResponse | ReadyMessage;

export interface Renderer {
  render(code: string, options: RenderOptions): Promise<string>;
  dispose(): void;
}
