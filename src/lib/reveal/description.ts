import { splitDmBlocks } from "@/lib/content/dmBlocks";
import { displayTitle } from "@/lib/content/title";
import type { Note } from "@/lib/content/types";

/** A piece of text in the two forms the bot may need: Telegram HTML, and plain text as a fallback. */
export interface TelegramText {
  html: string;
  plain: string;
}

export const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const plainFromHtml = (html: string): string =>
  html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export const textOf = (html: string): TelegramText => ({ html, plain: plainFromHtml(html) });

const HEADING = /^\s{0,3}#{1,6}\s/;
const FENCE = /^\s{0,3}(```|~~~)/;
const CALLOUT_START = /^\s{0,3}>\s*!?\[!([\w-]+)(?:\|[^\]]*)?\][+-]?/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;

/**
 * The "base text" of a page: what comes after the infobox and before the first heading
 * (for an NPC: the text before "Legami"; for a letter: the letter itself, which sits in a callout).
 * DM boxes are removed first, so nothing meant for the Master can ever leave the site.
 * Returns Markdown-ish source lines, already without infobox, code, tables and comments.
 */
function introSource(body: string): string {
  const { visible } = splitDmBlocks(body.replace(/\r\n/g, "\n"));
  const lines = visible
    .replace(/%%DM#\d+%%/g, "")
    .replace(/%%[\s\S]*?%%/g, "")
    .split("\n");

  const out: string[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (HEADING.test(line)) break; // the intro ends at the first heading

    const callout = CALLOUT_START.exec(line);
    if (callout) {
      // The infobox is the side panel: skip all of it. Other callouts (a letter...) keep their text.
      if (callout[1].toLowerCase() === "infobox") {
        while (i + 1 < lines.length && lines[i + 1].trim().startsWith(">")) i++;
      }
      continue; // the callout's own title line is not part of the text
    }
    const quote = QUOTE.exec(line);
    const text = quote ? quote[1] : line;
    if (/^\s*\|/.test(text) || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(text)) continue; // tables and rules
    out.push(text.replace(/\s+$/, ""));
  }
  return out.join("\n").trim();
}

function inlineToHtml(src: string): string {
  let s = src
    .replace(/!\[\[[^\]]*\]\]/g, "") // embeds
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/`=[^`]*`/g, "") // Dataview inline expressions
    .replace(/\[\[([^\]|#\\]+)(?:#[^\]|\\]*)?(?:\\?\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => alias ?? displayTitle(target.split("/").pop()!.trim()))
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "");
  s = escapeHtml(s);
  return s
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, "<b><i>$1</i></b>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/__([^_\n]+)__/g, "<b>$1</b>")
    .replace(/(?<![\w*])\*([^*\n]+)\*(?![\w*])/g, "<i>$1</i>")
    .replace(/(?<![\w_])_([^_\n]+)_(?![\w_])/g, "<i>$1</i>")
    .replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>");
}

function lineToHtml(line: string): string {
  const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line);
  if (bullet) return bullet[1].replace(/\t/g, "  ") + "• " + inlineToHtml(bullet[2]);
  const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
  if (heading) return `<b>${inlineToHtml(heading[1])}</b>`;
  return inlineToHtml(line.replace(/^\t+/, (t) => "  ".repeat(t.length)));
}

/** The base text split into paragraphs, ready for Telegram. Empty when the page has none. */
export function descriptionParagraphs(note: Note): TelegramText[] {
  const source = introSource(note.body);
  if (!source) return [];
  return source
    .split(/\n\s*\n/)
    .map((para) => textOf(para.split("\n").map(lineToHtml).join("\n").trim()))
    .filter((p) => p.plain.trim().length > 0);
}

/** A short plain-text preview for the panel. */
export function descriptionPreview(note: Note, max = 420): string {
  const text = descriptionParagraphs(note).map((p) => p.plain).join("\n\n");
  return text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, "") + "…";
}

/** Packs paragraphs into messages that fit Telegram's limit (4096 characters; a margin is kept for the markup). */
export function packMessages(paragraphs: TelegramText[], limit = 3800): TelegramText[] {
  const pieces: TelegramText[] = [];
  for (const p of paragraphs) {
    if (p.html.length <= limit) {
      pieces.push(p);
      continue;
    }
    // A very long paragraph: cut it at line ends, then at sentence ends.
    let rest = p.html;
    while (rest.length > limit) {
      const window = rest.slice(0, limit);
      const cut = Math.max(window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" "));
      const at = cut > limit * 0.5 ? cut : limit;
      pieces.push(textOf(rest.slice(0, at).trim()));
      rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(textOf(rest));
  }
  const messages: TelegramText[] = [];
  let current: TelegramText | null = null;
  for (const piece of pieces) {
    if (current && current.html.length + 2 + piece.html.length <= limit) {
      current = { html: current.html + "\n\n" + piece.html, plain: current.plain + "\n\n" + piece.plain };
    } else {
      if (current) messages.push(current);
      current = piece;
    }
  }
  if (current) messages.push(current);
  return messages;
}

export function joinTexts(parts: TelegramText[], separator = "\n\n"): TelegramText {
  return { html: parts.map((p) => p.html).join(separator), plain: parts.map((p) => p.plain).join(separator) };
}
