/**
 * DM-only boxes. In a page they are written as an Obsidian callout:
 *
 *   > [!DM] Optional title
 *   > Text only the master can read.
 *
 * (`> ![DM]` and `> [!master]` work too.) A box runs until the first blank line.
 *
 * For everyone but the master the boxes are CUT OUT of the page body on the server, so they never
 * reach the browser, the search index, backlinks or the editor. Each one leaves a one-line marker
 * (`%%DM#1%%`) so that a player editing the page does not lose it: the marker is turned back into
 * the box when the edit is saved.
 */

const START = /^\s{0,3}>\s*!?\[!?(?:dm|master)\]/i;
const FENCE = /^\s{0,3}(```|~~~)/;
const MARKER = /^%%DM#(\d+)%%[ \t]*$/gm;

/** Removes the DM boxes; returns the body without them and the removed boxes (in order). */
export function splitDmBlocks(body: string): { visible: string; blocks: string[] } {
  const lines = body.split("\n");
  const out: string[] = [];
  const blocks: string[] = [];
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = FENCE.exec(line);
    if (f) {
      fence = fence === null ? f[1] : fence === f[1] ? null : fence;
      out.push(line);
      continue;
    }
    if (fence === null && START.test(line)) {
      const block = [line];
      // Up to the first blank line: also the lazy continuation lines of a quote, so nothing leaks.
      while (i + 1 < lines.length && lines[i + 1].trim() !== "") block.push(lines[++i]);
      blocks.push(block.join("\n"));
      out.push(`%%DM#${blocks.length}%%`);
      continue;
    }
    out.push(line);
  }
  return { visible: out.join("\n"), blocks };
}

/**
 * Puts the boxes back where their markers are. A box whose marker was deleted is appended at the
 * end instead of being lost; a marker with an unknown number is dropped.
 */
export function restoreDmBlocks(submitted: string, blocks: string[]): string {
  const used = new Set<number>();
  let out = submitted.replace(MARKER, (_m, n: string) => {
    const i = Number(n) - 1;
    if (blocks[i] !== undefined && !used.has(i)) {
      used.add(i);
      return blocks[i];
    }
    return "";
  });
  const missing = blocks.filter((_b, i) => !used.has(i));
  if (missing.length) out = out.replace(/\s+$/, "") + "\n\n" + missing.join("\n\n") + "\n";
  return out;
}

export const hasDmMarker = (body: string) => /^%%DM#\d+%%[ \t]*$/m.test(body);
