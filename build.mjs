import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes("--watch");

const extensionConfig = {
  entryPoints: ["src/extension.ts"],
  bundle: true,
  outfile: "dist/extension.js",
  format: "cjs",
  platform: "node",
  target: "node18",
  external: ["vscode"],
  sourcemap: true,
  minify: false,
  plugins: [
    {
      name: "exclude-mermaid",
      setup(build) {
        build.onResolve({ filter: /^mermaid$/ }, () => ({
          path: "mermaid",
          external: true,
        }));
      },
    },
  ],
};

const webviewConfig = {
  entryPoints: ["src/webview/renderer.ts"],
  bundle: true,
  outfile: "dist/webview/renderer.js",
  format: "iife",
  platform: "browser",
  target: "chrome120",
  sourcemap: false,
  minify: true,
  splitting: false,
  define: {
    "process.env.NODE_ENV": '"production"',
  },
};

function copyStaticFiles() {
  mkdirSync("dist/webview", { recursive: true });
  copyFileSync("src/webview/renderer.html", "dist/webview/renderer.html");
}

if (watch) {
  const extCtx = await esbuild.context(extensionConfig);
  const webCtx = await esbuild.context(webviewConfig);
  copyStaticFiles();
  await Promise.all([extCtx.watch(), webCtx.watch()]);
  console.log("Watching for changes...");
} else {
  await Promise.all([
    esbuild.build(extensionConfig),
    esbuild.build(webviewConfig),
  ]);
  copyStaticFiles();
  console.log("Build complete.");
}
