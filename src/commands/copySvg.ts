import * as vscode from "vscode";
import type { WebviewRenderer } from "../renderer/WebviewRenderer";
import { extractMermaidBlocks, findBlockAtCursor } from "../markdown/extractMermaid";
import { getConfig, toRenderOptions } from "../config/settings";

export function createCopySvgCommand(renderer: WebviewRenderer) {
  return async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showErrorMessage("No active text editor.");
      return;
    }

    const document = editor.document;
    const blocks = extractMermaidBlocks(document.getText());

    if (blocks.length === 0) {
      vscode.window.showWarningMessage("No Mermaid blocks found.");
      return;
    }

    const cursorLine = editor.selection.active.line;
    const targetBlock = findBlockAtCursor(blocks, cursorLine) ?? blocks[0];
    const cfg = getConfig();

    try {
      const svg = await renderer.render(targetBlock.code, toRenderOptions(cfg));
      await vscode.env.clipboard.writeText(svg);
      vscode.window.showInformationMessage("SVG copied to clipboard.");
    } catch (err) {
      vscode.window.showErrorMessage(
        `Copy failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };
}
