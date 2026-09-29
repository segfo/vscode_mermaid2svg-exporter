import * as vscode from "vscode";
import * as path from "path";
import type { WebviewRenderer } from "../renderer/WebviewRenderer";
import type { FailedBlock } from "../renderer/Renderer";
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
    const fileName = path.basename(document.uri.fsPath);

    let successCount = 0;
    const errors: string[] = [];
    const failures: FailedBlock[] = [];
    const progressTitle = `書き出し中: ${fileName}`;
    renderer.showProgress(progressTitle, 0, blocks.length);

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Exporting ${blocks.length} Mermaid block(s)...`,
        cancellable: false,
      },
      async (progress) => {
        for (const [i, block] of blocks.entries()) {
          progress.report({
            message: `Block ${block.index} of ${blocks.length}`,
            increment: 100 / blocks.length,
          });

          let stage: FailedBlock["stage"] = "描画";
          try {
            const svg = await renderer.render(block.code, renderOptions);
            stage = "書き込み";
            const outputUri = resolveOutputPath(document.uri, block.index, cfg.outputDirectory);
            await writeSvgFile(outputUri, svg);
            successCount++;
          } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            errors.push(`Block ${block.index}: ${reason}`);
            failures.push({ block: block.index, line: block.lineStart + 1, stage, reason });
          }
          renderer.showProgress(progressTitle, i + 1, blocks.length);
        }
      }
    );

    if (failures.length === 0) {
      renderer.showResult(`完了: ${fileName} の ${blocks.length} ブロックを書き出しました`, []);
    } else {
      renderer.showResult(
        `失敗: ${fileName} の ${blocks.length} ブロック中 ${failures.length} ブロックを書き出せませんでした`,
        failures
      );
    }

    if (errors.length === 0) {
      vscode.window.showInformationMessage(`Exported ${successCount} SVG file(s) successfully.`);
    } else {
      vscode.window.showWarningMessage(
        `Exported ${successCount}/${blocks.length} blocks. Failed: ${errors.join("; ")}`
      );
    }
  };
}
