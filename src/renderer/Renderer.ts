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
