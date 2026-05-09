import * as vscode from "vscode";
import type { WebviewRenderer } from "../renderer/WebviewRenderer";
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

    let outputUri: vscode.Uri | undefined;
    let exportError: string | undefined;

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Exporting Mermaid block ${targetBlock.index}...`,
        cancellable: false,
      },
      async () => {
        try {
          const svg = await renderer.render(targetBlock.code, toRenderOptions(cfg));
          outputUri = resolveOutputPath(document.uri, targetBlock.index, cfg.outputDirectory);
          await writeSvgFile(outputUri, svg);
        } catch (err) {
          exportError = err instanceof Error ? err.message : String(err);
        }
      }
    );

    if (exportError) {
      vscode.window.showErrorMessage(`Export failed: ${exportError}`);
      return;
    }

    if (outputUri) {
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
