import * as vscode from "vscode";
import { WebviewRenderer } from "./renderer/WebviewRenderer";
import { createExportSvgCommand } from "./commands/exportSvg";
import { createExportAllCommand } from "./commands/exportAll";
import { createCopySvgCommand } from "./commands/copySvg";

let renderer: WebviewRenderer | undefined;

export function activate(context: vscode.ExtensionContext): void {
  renderer = new WebviewRenderer(context.extensionUri);

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "mermaidSvgExporter.export",
      createExportSvgCommand(renderer)
    ),
    vscode.commands.registerCommand(
      "mermaidSvgExporter.exportAll",
      createExportAllCommand(renderer)
    ),
    vscode.commands.registerCommand(
      "mermaidSvgExporter.copySvg",
      createCopySvgCommand(renderer)
    ),
    { dispose: () => renderer?.dispose() }
  );
}

export function deactivate(): void {
  renderer?.dispose();
  renderer = undefined;
}
