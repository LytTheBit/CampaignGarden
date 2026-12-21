import { placeholderUrl } from "./placeholder";
import { lookupImage } from "./images";
import { encodeMarkdownPath } from "./slug";
import type { Note } from "./types";
import type { Vault } from "./vault";

/** Url of a page's picture: its `Immagine` property, else the first image embedded in the text. */
export function noteImageUrl(note: Note, vault: Vault, withPlaceholder = false): string | null {
  return ownImageUrl(note, vault) ?? (withPlaceholder ? placeholderUrl(note) : null);
}

function ownImageUrl(note: Note, vault: Vault): string | null {
  const raw = note.frontmatter.Immagine ?? note.frontmatter.immagine;
  const first = Array.isArray(raw) ? raw[0] : raw;
  const sources = [typeof first === "string" ? first : "", note.body.slice(0, 4000)];
  for (const text of sources) {
    const embed = /!\[\[([^\]|]+\.(?:png|jpe?g|webp|gif|avif|svg))/i.exec(text);
    if (embed) {
      const url = lookupImage(vault.images, embed[1]);
      if (url) return encodeMarkdownPath(url);
    }
    const md = /!\[[^\]]*\]\((\/[^)\s]+)\)/.exec(text);
    if (md) return md[1];
  }
  return null;
}

/** The first lines of a page as plain text, for link previews. Skips boxes, tables and code. */
export function noteExcerpt(note: Note, max = 240): string {
  const lines = note.body.replace(/```[\s\S]*?```/g, "\n").replace(/%%[\s\S]*?%%/g, "").split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (out.length) break; // end of the first paragraph
      continue;
    }
    if (/^(>|\||#|---|\*\*\*|!\[|<|\[!|\.+$)/.test(t)) {
      if (out.length) break;
      continue;
    }
    out.push(t);
  }
  const text = out
    .join(" ")
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[\[([^\]|#\\]+)(?:#[^\]|\\]+)?(?:\\?\|([^\]]+))?\]\]/g, (_, t: string, a?: string) => a ?? t)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 40)).trimEnd() + "…";
}
