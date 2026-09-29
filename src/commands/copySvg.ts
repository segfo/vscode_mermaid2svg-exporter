import * as vscode from "vscode";
import * as path from "path";
import type { WebviewRenderer } from "../renderer/WebviewRenderer";
import type { FailedBlock } from "../renderer/Renderer";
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
    const label = `${path.basename(document.uri.fsPath)} のブロック ${targetBlock.index}`;

    renderer.showProgress(`書き出し中: ${label}`, 0, 1);
    let stage: FailedBlock["stage"] = "描画";
    try {
      const svg = await renderer.render(targetBlock.code, toRenderOptions(cfg));
      stage = "書き込み";
      await vscode.env.clipboard.writeText(svg);
      renderer.showResult(`完了: ${label} をクリップボードへコピーしました`, []);
      vscode.window.showInformationMessage("SVG copied to clipboard.");
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      renderer.showResult(`失敗: ${label} をクリップボードへコピーできませんでした`, [
        { block: targetBlock.index, line: targetBlock.lineStart + 1, stage, reason },
      ]);
      vscode.window.showErrorMessage(`Copy failed: ${reason}`);
    }
  };
}
