import mermaid from "mermaid";
import type { RenderRequest, RenderResponse, RenderErrorResponse } from "../renderer/Renderer";

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
};

const vscode = acquireVsCodeApi();

let currentTheme: string | null = null;
let renderCounter = 0;

function ensureMermaidInitialized(theme: string): void {
  if (theme === currentTheme) return;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: theme as Parameters<typeof mermaid.initialize>[0]["theme"],
    suppressErrorRendering: true,
  });
  currentTheme = theme;
}

async function handleRenderRequest(request: RenderRequest): Promise<void> {
  const { requestId, code, theme } = request;

  try {
    ensureMermaidInitialized(theme);

    const elementId = `mermaid-render-${++renderCounter}`;
    const { svg } = await mermaid.render(elementId, code);

    const response: RenderResponse = {
      type: "rendered",
      requestId,
      svg,
    };
    vscode.postMessage(response);
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const errorResponse: RenderErrorResponse = {
      type: "renderError",
      requestId,
      error: errorMessage,
    };
    vscode.postMessage(errorResponse);
  }
}

window.addEventListener("message", (event) => {
  const message = event.data as RenderRequest;
  if (message.type === "render") {
    handleRenderRequest(message);
  }
});
