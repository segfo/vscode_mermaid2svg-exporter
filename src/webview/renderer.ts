import mermaid from "mermaid";
import type {
  ExtensionMessage,
  RenderRequest,
  RenderResponse,
  RenderErrorResponse,
  ReadyMessage,
  StatusMessage,
} from "../renderer/Renderer";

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

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  // textContent, never innerHTML: error messages contain the user's diagram source
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function setStatus(status: Omit<StatusMessage, "type">): void {
  const container = document.getElementById("status");
  if (!container) return;
  container.dataset.level = status.level;

  const children: HTMLElement[] = [element("div", status.text, "status-text")];
  const failures = status.failures ?? [];
  if (failures.length > 0) {
    children.push(element("div", `失敗したブロック（${failures.length}件）`, "failures-title"));
    const table = element("table");
    const header = element("tr");
    for (const title of ["ブロック", "開始行", "段階", "理由"]) {
      header.append(element("th", title));
    }
    table.append(header);
    for (const failure of failures) {
      const row = element("tr");
      row.append(
        element("td", String(failure.block)),
        element("td", String(failure.line)),
        element("td", failure.stage),
        element("td", failure.reason, "reason")
      );
      table.append(row);
    }
    children.push(table);
  }
  container.replaceChildren(...children);
}

window.addEventListener("message", (event) => {
  const message = event.data as ExtensionMessage;
  if (message.type === "render") {
    handleRenderRequest(message);
  } else if (message.type === "status") {
    setStatus(message);
  }
});

setStatus({ text: "待機中", level: "done" });

// VS Code flushes messages queued during load after at most 200ms, even if this
// script has not run yet; requests delivered before the listener exists are lost.
// The extension waits for this message before sending any render request.
const ready: ReadyMessage = { type: "ready" };
vscode.postMessage(ready);
