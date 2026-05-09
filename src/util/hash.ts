import { createHash } from "crypto";

export function hashContent(code: string, theme: string): string {
  return createHash("sha256")
    .update(code)
    .update("\x00")
    .update(theme)
    .digest("hex")
    .slice(0, 16);
}
