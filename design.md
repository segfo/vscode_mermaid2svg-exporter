# Mermaid SVG Exporter for VSCode
## 完全外部コマンド非依存アーキテクチャ設計

---

# 目的

VSCode 上で編集している Mermaid 図を SVG としてエクスポートする。

ただし以下を厳格に満たす。

- 外部コマンド非依存
- npx 不使用
- mmdc 不使用
- Puppeteer 不使用
- Playwright 不使用
- child_process 不使用
- Docker 不使用
- 外部ブラウザ不使用

すべて VSCode Extension Host + Webview 内で完結させる。

---

# 基本方針

Mermaid のレンダリングは Node.js 上ではなく、
VSCode Webview 内で実行する。

理由:

- Mermaid は DOM を必要とする
- Webview は Chromium ベース
- DOM API が利用可能
- VSCode に内蔵されている
- 追加インストール不要

---

# 全体アーキテクチャ

```text
┌────────────────────────────┐
│ VSCode Extension Host      │
├────────────────────────────┤
│ Commands                   │
│ Markdown Parser            │
│ SVG Optimizer              │
│ File Writer                │
│ Render Coordinator         │
└────────────┬───────────────┘
             │ postMessage
             ▼
┌────────────────────────────┐
│ Hidden Webview Renderer    │
├────────────────────────────┤
│ mermaid.initialize()       │
│ mermaid.render()           │
│ SVG generation             │
└────────────┬───────────────┘
             │ SVG string
             ▼
┌────────────────────────────┐
│ SVG Output                 │
└────────────────────────────┘
```

---

# 設計原則

## 1. 完全自己完結

実行時に必要なのは:

- VSCode
- Extension 本体

のみ。

追加バイナリ不要。

---

## 2. Pure TypeScript / JavaScript

使用技術:

- TypeScript
- Mermaid JS API
- VSCode API
- SVGO

のみ。

---

## 3. Headless Webview Renderer

Webview はユーザー表示用ではなく、
内部レンダラーとして利用する。

---

# ディレクトリ構成

```text
src/
  extension.ts

  commands/
    exportSvg.ts
    exportAll.ts

  renderer/
    Renderer.ts
    WebviewRenderer.ts
    RenderQueue.ts

  markdown/
    extractMermaid.ts

  svg/
    optimizeSvg.ts
    patchSvg.ts

  webview/
    renderer.html
    renderer.ts

  config/
    settings.ts

  util/
    hash.ts
    file.ts
```

---

# コンポーネント設計

---

# Extension Host

責務:

- command registration
- markdown extraction
- render orchestration
- svg optimization
- file output

---

# Webview Renderer

責務:

- Mermaid 初期化
- SVG 生成
- render isolation

---

# SVG Optimizer

責務:

- svgo optimize
- responsive patch
- cleanup

---

# Markdown Extractor

責務:

- fenced mermaid block 抽出
- block index 管理

---

# レンダリングフロー

## 単一 Mermaid Export

```text
User Command
   ↓
Get Mermaid Source
   ↓
Send to Webview
   ↓
mermaid.render()
   ↓
Receive SVG
   ↓
SVGO Optimize
   ↓
Write SVG File
```

---

# Webview Render Lifecycle

## 初期化

Extension 起動時:

```text
Create hidden webview
   ↓
Load renderer bundle
   ↓
Initialize mermaid
   ↓
Ready
```

## Ready 通知

Webview は message listener を登録した直後に Extension へ通知する。

```json
{ "type": "ready" }
```

Extension はこの通知を受け取るまで Render Request を送らない。

理由:

- VS Code は Webview の読み込み中に届いた message を溜めておき、「読み込み完了」か「200ms 経過」の早い方で Webview へ渡す
- renderer bundle（mermaid 同梱で約3MB）の実行が 200ms を超えると、listener 登録前に message が渡されて消える
- 対策前は、Webview 生成直後の最初の Render Request（一括 Export の1番目の block）がまれに timeout していた

Ready 待ちには上限 30秒 を設ける（renderer bundle が読み込めないとき Render Queue が詰まるのを防ぐ）。
Panel が閉じられたら Ready 待ちを失敗させ、次の Render で Panel と Ready 待ちを作り直す。

---

# タブの状態表示

Renderer の Webview は「Mermaid SVG Exporter」タブとして開き、生成の状態を表示する。
状態は3つで、進捗はプログレスバーで表す。

```text
Webview準備中…                  renderer.html に最初から書く
   ↓
書き出し中: sample.md           各コマンドが開始時と1ブロック処理するごとに送る
███████░░░░░  3 / 5 ブロック     （処理した数 = 成功 + 失敗。キャッシュから返ったブロックも数える）
   ↓
完了: …（時刻）                 各コマンドが終わりに送る
  または
失敗: …（時刻） ＋ 失敗したブロックの表
```

Extension → Webview:

```json
{ "type": "status", "state": "exporting", "title": "書き出し中: sample.md", "done": 3, "total": 5 }
```

```json
{
  "type": "status",
  "state": "finished",
  "title": "失敗: sample.md の 5 ブロック中 2 ブロックを書き出せませんでした（09:46:52）",
  "failures": [
    { "block": 3, "line": 21, "stage": "描画", "reason": "Parse error on line 2: ..." }
  ]
}
```

`finished` で `failures` が空なら完了、1件以上なら失敗として表示する。

Extension は最後に送った状態を覚えておき、Panel が新しく Ready になったときにそれを送る
（書き出しの開始時はまだ Panel が無い／タブが途中で閉じられて作り直された、の両方で最新の状態を出すため）。

失敗したブロックだけを表にする（成功したブロックは件数のみ）。列:

- ブロック: Markdown 内の何番目の Mermaid block か（出力ファイル名の番号と同じ）
- 開始行: ```` ```mermaid ```` の行（1始まり）
- 段階: `描画`（Webview・Mermaid 側）か `書き込み`（SVG ファイルの保存・クリップボードへのコピー）
- 理由: エラー文の全文。構文エラーの `^` が揃うよう等幅・改行保持で表示する

設計上の制約:

- mermaid.render() は作業用の要素を body に置くので、body は `visibility: hidden` のまま、状態の欄だけ `visibility: visible` で表示する
- 状態の message も Ready 通知の後に送る（前に送ると Render Request と同じく消える）
- VS Code は読み込み完了か 200ms 経過まで Webview を表示しないので、読み込みが速いと「Webview準備中…」は見えない
- エラー文には利用者の図の本文が混ざるので、表は textContent で組み立てる（innerHTML は使わない）
- タブが閉じているときは状態を出すためだけにタブを開かない（次の Render がタブを開いたときに最新の状態を出す）
- Render の送り直しはタブに出さない（Output パネルの warning のみ）

---

# Render Request

Extension → Webview:

```json
{
  "type": "render",
  "requestId": "abc123",
  "code": "graph TD; A-->B",
  "theme": "default"
}
```

---

# Render Response

Webview → Extension:

```json
{
  "type": "rendered",
  "requestId": "abc123",
  "svg": "<svg>...</svg>"
}
```

---

# Mermaid 初期化

```ts
mermaid.initialize({
  startOnLoad: false,
  securityLevel: "strict",
  theme: "default"
});
```

---

# Renderer Interface

```ts
export interface Renderer {
  render(
    code: string,
    options: RenderOptions
  ): Promise<string>;
}
```

---

# RenderOptions

```ts
export interface RenderOptions {
  theme: MermaidTheme;
  optimizeSvg: boolean;
}
```

---

# MermaidTheme

```ts
export type MermaidTheme =
  | "default"
  | "dark"
  | "forest"
  | "neutral";
```

---

# WebviewRenderer

```ts
export class WebviewRenderer implements Renderer {
  async render(
    code: string,
    options: RenderOptions
  ): Promise<string>;
}
```

---

# SVG最適化

使用:

- svgo

---

# SVGO設定

```ts
const result = optimize(svg, {
  plugins: [
    "preset-default",
    "removeDimensions"
  ]
});
```

---

# Responsive SVG化

変換:

```svg
width="100%"
height="100%"
```

または dimensions 除去。

---

# Markdown Mermaid 抽出

対象:

````markdown
```mermaid
graph TD
A-->B
```
````

---

# 抽出ライブラリ

```text
markdown-it
```

---

# 抽出処理

```ts
token.info === "mermaid"
```

---

# 出力戦略

## デフォルト

```text
<source>-<index>.svg
```

例:

```text
architecture-1.svg
```

---

# 保存先

## adjacent mode

```text
docs/design.md
docs/design-1.svg
```

---

# Configurable Output Directory

```json
{
  "mermaidSvgExporter.outputDirectory": "generated"
}
```

---

# VSCode Commands

| Command | Description |
|---|---|
| export | 現在図をSVG出力 |
| exportAll | 全図出力 |
| preview | プレビュー |
| copySvg | SVGコピー |

---

# package.json

```json
{
  "activationEvents": [
    "onCommand:mermaidSvgExporter.export"
  ],

  "contributes": {
    "commands": [
      {
        "command": "mermaidSvgExporter.export",
        "title": "Export Mermaid as SVG"
      }
    ]
  }
}
```

---

# 依存関係

## runtime dependencies

```json
{
  "dependencies": {
    "mermaid": "^11",
    "markdown-it": "^14",
    "svgo": "^3"
  }
}
```

---

# 明示的に禁止する依存

以下は禁止。

```text
mmdc
puppeteer
playwright
child_process
exec
spawn
docker
chromium download
```

---

# セキュリティ設計

## Mermaid securityLevel

```ts
securityLevel: "strict"
```

---

# Webview CSP

```html
Content-Security-Policy:
default-src 'none';
script-src 'nonce-xxxx';
style-src 'unsafe-inline';
```

---

# エラーハンドリング

## Mermaid Syntax Error

```text
Parse error on line 3
```

をそのまま表示。

---

# Render Timeout

長時間 render は timeout。

```ts
Promise.race([
  render(),
  timeout(5000)
]);
```

timeout の計測は Ready 通知を受け取った後に始める（Webview の読み込み時間を含めない）。

## Timeout 時の再送

timeout したときだけ、同じ Render Request を1回だけ再送する（Render Queue の同じ1件の中で行う）。

再送しないもの:

- Mermaid が返したエラー（構文エラー等）: 何度送っても同じ結果になる
- Panel が閉じられた: 再送するとユーザーが閉じたタブを開き直してしまう
- Ready 待ちの上限超過: renderer bundle が読み込めていないので、再送しても届かない

Ready 通知があれば再送は発動しない想定なので、発動したら Output パネル「Mermaid SVG Exporter」へ warning を1行書く（原因不明の取りこぼしを再送で隠さないため）。

---

# Render Queue

同時 render を直列化。

理由:

- Mermaid internal state競合回避
- Webview負荷軽減

---

# Queue設計

```text
Request
  ↓
Queue
  ↓
Single Render Worker
  ↓
Response
```

---

# キャッシュ戦略

hash:

```text
hash(code + theme)
```

一致時は再render回避。

---

# Hash用途

- save optimization
- duplicate render防止

---

# プレビュー設計

optional。

```text
Editor Change
   ↓
Debounce
   ↓
Render
   ↓
Preview Update
```

---

# 推奨Debounce

```text
300ms
```

---

# Remote Development互換

本設計は以下で動作可能。

- VSCode Remote SSH
- Dev Containers
- GitHub Codespaces

理由:

- 外部 binary 不要
- Electron 内完結

---

# テスト戦略

## Unit Test

- markdown extraction
- filename generation
- config resolution

---

# Integration Test

- mermaid rendering
- svg optimization

---

# E2E

VSCode Extension Test Runner。

---

# MVPスコープ

## v0.1

含める:

- Mermaid → SVG export
- Markdown fenced block support
- SVG optimization
- batch export

除外:

- PNG
- PDF
- Live Preview

---

# 将来拡張

## PNG export

SVG → Canvas変換。

---

# PDF export

SVG embedding。

---

# Theme Presets

```json
{
  "github": {},
  "gitlab": {},
  "mkdocs": {}
}
```

---

# 最終方針

このプラグインは:

```text
Mermaid Preview Tool
```

ではなく:

```text
Deterministic SVG Asset Generator
```

として設計する。

つまり:

```text
Mermaid Source
   ↓
Deterministic Render
   ↓
Optimized SVG
   ↓
Documentation Pipeline
```

を主目的とする。