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

export type StatusLevel = "busy" | "done" | "error";

// One row of the failure table shown in the renderer tab
export interface FailedBlock {
  block: number;
  // 1-based line of the ```mermaid fence in the Markdown
  line: number;
  stage: "描画" | "書き込み";
  reason: string;
}

// Status text shown in the renderer tab
export interface StatusMessage {
  type: "status";
  text: string;
  level: StatusLevel;
  failures?: FailedBlock[];
}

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
  // label names the block in the renderer tab status, e.g. "sample.md のブロック 2/5"
  render(code: string, options: RenderOptions, label?: string): Promise<string>;
  dispose(): void;
}
