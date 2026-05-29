export function patchSvg(svg: string): string {
  if (!svg.includes("xmlns=")) {
    svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  // Mermaid v11 sometimes emits max-width as inline style on root <svg>
  svg = svg.replace(/(<svg[^>]*)\sstyle="[^"]*max-width:[^"]*"/i, '$1 width="100%"');

  // Strip accidental <div> wrapper
  svg = svg.replace(/^<div[^>]*>([\s\S]*)<\/div>$/i, "$1").trim();

  // DOMPurify outputs HTML void elements like <br> without self-closing slash,
  // which breaks SVGO's XML parser. Normalize to <br/> for valid SVG/XML.
  svg = svg.replace(/<br\s*>/gi, "<br/>");

  return svg;
}
