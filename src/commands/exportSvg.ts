import * as vscode from "vscode";
import * as path from "path";
import type { WebviewRenderer } from "../renderer/WebviewRenderer";
import type { FailedBlock } from "../renderer/Renderer";
import { extractMermaidBlocks, findBlockAtCursor } from "../markdown/extractMermaid";
import { resolveOutputPath, writeSvgFile } from "../util/file";
import { getConfig, toRenderOptions } from "../config/settings";

export function createExportSvgCommand(renderer: WebviewRenderer) {
  return async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showErrorMessage("No active text editor.");
      return;
    }

    const document = editor.document;
    const blocks = extractMermaidBlocks(document.getText());

    if (blocks.length === 0) {
      vscode.window.showWarningMessage("No Mermaid blocks found in the current file.");
      return;
    }

    const cursorLine = editor.selection.active.line;
    const targetBlock = findBlockAtCursor(blocks, cursorLine) ?? blocks[0];
    const cfg = getConfig();
    const label = `${path.basename(document.uri.fsPath)} のブロック ${targetBlock.index}`;

    let outputUri: vscode.Uri | undefined;
    let failure: FailedBlock | undefined;
    renderer.showProgress(`書き出し中: ${label}`, 0, 1);

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Exporting Mermaid block ${targetBlock.index}...`,
        cancellable: false,
      },
      async () => {
        let stage: FailedBlock["stage"] = "描画";
        try {
          const svg = await renderer.render(targetBlock.code, toRenderOptions(cfg));
          stage = "書き込み";
          outputUri = resolveOutputPath(document.uri, targetBlock.index, cfg.outputDirectory);
          await writeSvgFile(outputUri, svg);
        } catch (err) {
          failure = {
            block: targetBlock.index,
            line: targetBlock.lineStart + 1,
            stage,
            reason: err instanceof Error ? err.message : String(err),
          };
        }
      }
    );

    if (failure) {
      renderer.showResult(`失敗: ${label} を書き出せませんでした`, [failure]);
      vscode.window.showErrorMessage(`Export failed: ${failure.reason}`);
      return;
    }

    if (outputUri) {
      renderer.showResult(`完了: ${label} を ${path.basename(outputUri.fsPath)} へ書き出しました`, []);
      const openAction = "Open SVG";
      const result = await vscode.window.showInformationMessage(
        `SVG exported: ${outputUri.fsPath}`,
        openAction
      );
      if (result === openAction) {
        await vscode.commands.executeCommand("vscode.open", outputUri);
      }
    }
  };
}
