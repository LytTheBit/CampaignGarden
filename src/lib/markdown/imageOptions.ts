import { visit } from "unist-util-visit";
import type { Element, Root } from "hast";

/**
 * Image options, written the way Obsidian users already do:
 *   ![[map.png|300]]            width in pixels
 *   ![[map.png|300x200]]        width x height (cropped to fit)
 *   ![[map.png|40%]]            width as a share of the text column
 *   ![[map.png|right]]          float right  (left | right | center)
 *   ![[map.png|right|300]]      options combine, in any order
 *   ![[map.png|1/2]]           a fraction of the text column: 1/2, 1/3, 1/4, 2/3, 3/4, 1/1
 *   ![[map.png|meta]]          the same in words: meta | terzo | quarto | intera
 *   ![[map.png|small]]          small | medium | large | full
 *   ![text|left|300](url)       same options in the alt text of a normal image
 *   ![text](url#right)          or after a "#" in the address
 * Everything that is not an option stays as the alt text.
 */
const ALIGN = new Set(["left", "right", "center"]);
const SIZE: Record<string, string> = { small: "12rem", medium: "20rem", large: "32rem", wide: "100%", full: "100%" };

/** Fractions written in words (Italian) -> [numerator, denominator]. */
const FRACTION_WORDS: Record<string, [number, number]> = {
  meta: [1, 2], "metà": [1, 2], mezza: [1, 2], mezzo: [1, 2],
  terzo: [1, 3], "un-terzo": [1, 3],
  quarto: [1, 4], "un-quarto": [1, 4],
  intera: [1, 1], intero: [1, 1], piena: [1, 1], pieno: [1, 1],
};

interface Parsed {
  alt: string;
  align?: string;
  width?: string;
  height?: number;
  size?: string;
  /** Share of the text column, 0-1 (from "1/2", "terzo", ...). */
  fraction?: number;
}

function readToken(token: string, out: Parsed): boolean {
  const t = token.trim().toLowerCase();
  if (ALIGN.has(t)) { out.align = t; return true; }
  if (t in SIZE) { out.size = SIZE[t]; return true; }
  if (t === "inline") return true;
  const word = FRACTION_WORDS[t.replace(/\s+/g, "-")];
  if (word) { out.fraction = word[0] / word[1]; return true; }
  let m = /^(\d)\/(\d)$/.exec(t);
  if (m && Number(m[2]) >= 1 && Number(m[1]) >= 1 && Number(m[1]) <= Number(m[2])) {
    out.fraction = Number(m[1]) / Number(m[2]);
    return true;
  }
  m = /^(\d{1,4})$/.exec(t);
  if (m) { out.width = `${m[1]}px`; return true; }
  m = /^(\d{1,4})x(\d{1,4})$/.exec(t);
  if (m) { out.width = `${m[1]}px`; out.height = Number(m[2]); return true; }
  m = /^(\d{1,3})%$/.exec(t);
  if (m) { out.width = `${Math.min(100, Number(m[1]))}%`; return true; }
  return false;
}

export function parseImageOptions(altRaw: string, src: string): { parsed: Parsed; src: string } {
  const out: Parsed = { alt: "" };

  const names: string[] = [];
  for (const token of altRaw.split("|")) {
    if (!readToken(token, out) && token.trim()) names.push(token.trim());
  }
  // The last readable name wins (an Obsidian alias comes after the file name).
  out.alt = (names[names.length - 1] ?? "").replace(/\.\w{2,5}$/, "");

  let cleanSrc = src;
  const hash = src.indexOf("#");
  if (hash >= 0) {
    const tokens = src.slice(hash + 1).split(/[&,|]/);
    const probe: Parsed = { alt: "" };
    if (tokens.length > 0 && tokens.every((t) => readToken(t, probe))) {
      Object.assign(out, { ...probe, alt: out.alt });
      cleanSrc = src.slice(0, hash);
    }
  }
  return { parsed: out, src: cleanSrc };
}

/** Runs after sanitizing, so the classes and styles added here are kept. */
export function rehypeImageOptions() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "img") return;
      const { parsed, src } = parseImageOptions(String(node.properties?.alt ?? ""), String(node.properties?.src ?? ""));

      const style: string[] = [];
      const width = parsed.width ?? parsed.size;
      if (parsed.fraction !== undefined && !width) {
        // The width is a share of the text column. On a phone small shares would be tiny, so there
        // the image is wider (1/4 -> half the screen, 1/2 -> 80%, from 2/3 up the full width).
        const pct = Math.round(parsed.fraction * 10000) / 100;
        const phone = parsed.fraction >= 0.6 ? 100 : Math.round(Math.max(50, 50 + (parsed.fraction - 0.25) * 120));
        style.push(`--w:${pct}%`, `--wm:${phone}%`);
      }
      if (width) style.push(`width:${width}`);
      if (parsed.height) style.push(`height:${parsed.height}px`, "object-fit:cover");

      const classes: string[] = [];
      if (parsed.align) classes.push(`img-${parsed.align}`);
      if (parsed.fraction !== undefined && !width) classes.push("img-frac");

      node.properties = {
        ...node.properties,
        src,
        alt: parsed.alt,
        ...(classes.length ? { className: classes } : {}),
        ...(style.length ? { style: style.join(";") } : {}),
      };
    });
  };
}
