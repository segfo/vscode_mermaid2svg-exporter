import * as vscode from "vscode";
import type { MermaidTheme, RenderOptions } from "../renderer/Renderer";

export interface ExtensionConfig {
  outputDirectory: string;
  theme: MermaidTheme;
  optimizeSvg: boolean;
  renderTimeout: number;
}

export function getConfig(): ExtensionConfig {
  const cfg = vscode.workspace.getConfiguration("mermaidSvgExporter");
  return {
    outputDirectory: cfg.get<string>("outputDirectory", ""),
    theme: cfg.get<MermaidTheme>("theme", "default"),
    optimizeSvg: cfg.get<boolean>("optimizeSvg", true),
    renderTimeout: cfg.get<number>("renderTimeout", 5000),
  };
}

export function toRenderOptions(cfg: ExtensionConfig): RenderOptions {
  return {
    theme: cfg.theme,
    optimizeSvg: cfg.optimizeSvg,
    timeout: cfg.renderTimeout,
  };
}
