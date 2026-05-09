import * as vscode from "vscode";
import type { WebviewRenderer } from "../renderer/WebviewRenderer";
import { extractMermaidBlocks } from "../markdown/extractMermaid";
import { resolveOutputPath, writeSvgFile } from "../util/file";
import { getConfig, toRenderOptions } from "../config/settings";

export function createExportAllCommand(renderer: WebviewRenderer) {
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

    const cfg = getConfig();
    const renderOptions = toRenderOptions(cfg);

    let successCount = 0;
    const errors: string[] = [];

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Exporting ${blocks.length} Mermaid block(s)...`,
        cancellable: false,
      },
      async (progress) => {
        for (const block of blocks) {
          progress.report({
            message: `Block ${block.index} of ${blocks.length}`,
            increment: 100 / blocks.length,
          });

          try {
            const svg = await renderer.render(block.code, renderOptions);
            const outputUri = resolveOutputPath(document.uri, block.index, cfg.outputDirectory);
            await writeSvgFile(outputUri, svg);
            successCount++;
          } catch (err) {
            errors.push(
              `Block ${block.index}: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      }
    );

    if (errors.length === 0) {
      vscode.window.showInformationMessage(`Exported ${successCount} SVG file(s) successfully.`);
    } else {
      vscode.window.showWarningMessage(
        `Exported ${successCount}/${blocks.length} blocks. Failed: ${errors.join("; ")}`
      );
    }
  };
}
