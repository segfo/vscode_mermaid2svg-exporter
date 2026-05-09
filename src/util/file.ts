import * as vscode from "vscode";
import * as path from "path";

export function resolveOutputPath(
  sourceUri: vscode.Uri,
  index: number,
  outputDirectory: string
): vscode.Uri {
  const sourceDir = path.dirname(sourceUri.fsPath);
  const baseName = path.basename(sourceUri.fsPath, path.extname(sourceUri.fsPath));
  const svgName = `${baseName}-${index}.svg`;

  if (outputDirectory && outputDirectory.trim() !== "") {
    const resolvedDir = path.isAbsolute(outputDirectory)
      ? outputDirectory
      : path.resolve(sourceDir, outputDirectory);
    return vscode.Uri.file(path.join(resolvedDir, svgName));
  }

  return vscode.Uri.file(path.join(sourceDir, svgName));
}

export async function writeSvgFile(uri: vscode.Uri, content: string): Promise<void> {
  const bytes = Buffer.from(content, "utf8");
  await vscode.workspace.fs.writeFile(uri, bytes);
}
