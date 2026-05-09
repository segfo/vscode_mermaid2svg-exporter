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

export type WebviewMessage = RenderResponse | RenderErrorResponse;

export interface Renderer {
  render(code: string, options: RenderOptions): Promise<string>;
  dispose(): void;
}
