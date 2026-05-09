import MarkdownIt from "markdown-it";

export interface MermaidBlock {
  code: string;
  index: number;
  lineStart: number;
}

const md = new MarkdownIt({ html: false, linkify: false, typographer: false });

export function extractMermaidBlocks(markdown: string): MermaidBlock[] {
  const tokens = md.parse(markdown, {});
  const blocks: MermaidBlock[] = [];
  let index = 1;

  for (const token of tokens) {
    if (token.type === "fence" && token.info.trim() === "mermaid") {
      blocks.push({
        code: token.content.trim(),
        index,
        lineStart: token.map ? token.map[0] : 0,
      });
      index++;
    }
  }

  return blocks;
}

export function findBlockAtCursor(
  blocks: MermaidBlock[],
  cursorLine: number
): MermaidBlock | null {
  let target: MermaidBlock | null = null;
  for (const block of blocks) {
    if (block.lineStart <= cursorLine) {
      target = block;
    }
  }
  return target;
}
