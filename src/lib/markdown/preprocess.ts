import { encodeMarkdownPath } from "@/lib/content/slug";
import { GithubSlugger, WIKILINK_RE, type Vault } from "@/lib/content/vault";
import type { Note } from "@/lib/content/types";
import { convertLegacyMap } from "@/lib/maps/build";
import { expandLists } from "./lists";
import { expandDataview, expandInlineDataview } from "./dataview";
import { displayTitle } from "@/lib/content/title";
import { linkLabel } from "@/lib/content/rename";
import { lookupImage } from "@/lib/content/images";
import { safeEmbedUrl } from "@/lib/embedHosts";
import { UPLOAD_PREFIX, isPdfPath, uploadUrl } from "@/lib/uploads";

const escapeLabel = (s: string) => s.replace(/([[\]])/g, "\\$1");

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  return String(value);
}

/** Applies `fn` to the text outside fenced code blocks only. */
function outsideFences(md: string, fn: (chunk: string) => string): string {
  return md
    .split(/(^```[\s\S]*?^```|^~~~[\s\S]*?^~~~)/m)
    .map((chunk, i) => (i % 2 === 1 ? chunk : fn(chunk)))
    .join("");
}

/**
 * The old site's "Mappamondo" note only held a script redirecting to /cosmo-harret.html.
 * Raw HTML is never rendered here, so that stub becomes a real ```cosmo block: a link like
 * [[Mappamondo]] then opens a page that shows the interactive Cosmo.
 */
function convertLegacyCosmo(body: string): string {
  return body.replace(
    /<script[^>]*>\s*(?:window\.)?location\.(?:replace|assign|href)\s*[(=]\s*["'][^"']*cosmo[^"']*["'][^<]*<\/script>/gi,
    "```cosmo\naltezza: 780\npannello: sì\n```",
  );
}

/**
 * Old notes embed big files (rulebooks on OneDrive...) with a raw <iframe>. Raw HTML is never
 * rendered, so an iframe pointing to an allowed site becomes an ```incorpora block (see render.ts).
 */
function convertLegacyIframes(body: string): string {
  return body.replace(/<iframe\b[^>]*>\s*(?:<\/iframe>)?/gi, (tag) => {
    const src = /\bsrc\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2];
    const url = src ? safeEmbedUrl(src.replace(/&amp;/g, "&")) : null;
    if (!url) return tag;
    const height = /\bheight\s*=\s*["']?(\d+)/i.exec(tag)?.[1];
    return `\n\n\`\`\`incorpora\n${url}${height ? `\naltezza: ${height}` : ""}\n\`\`\`\n\n`;
  });
}

/**
 * Turns Obsidian-flavoured markdown into plain CommonMark+GFM:
 *  - wikilinks / embeds become normal links and images (dead links are tagged),
 *  - inline Dataview `= this["Field"]` is replaced with the frontmatter value,
 *  - leftover "{ .class }" attribute lines are dropped.
 */
export function preprocess(note: Note, vault: Vault): string {
  return outsideFences(expandDataview(expandLists(convertLegacyIframes(convertLegacyCosmo(convertLegacyMap(note.body, note))), note, vault), note, vault), (chunk) => {
    let md = chunk;

    md = md.replace(/`=\s*this\[\s*"([^"]+)"\s*\]`/g, (_, key: string) =>
      formatValue(note.frontmatter[key]),
    );
    md = expandInlineDataview(md, note, vault); // = this.Nome, = choice(...), ...
    md = md.replace(/^\{\s*\.[^}\n]*\}\s*$/gm, "");
    // DM boxes: "> ![DM]" is read as "> [!DM]"; the markers left where boxes were cut out show nothing.
    md = md.replace(/^(\s{0,3}>\s*)!\[(dm|master)\]/gim, "$1[!dm]").replace(/^%%DM#\d+%%[ \t]*$/gm, "");

    return md.replace(
      WIKILINK_RE,
      (_all, bang: string, target: string, heading?: string, alias?: string) => {
        const base = target.split("/").pop() as string;

        if (bang === "!" && target.trim().startsWith(UPLOAD_PREFIX)) {
          // File uploaded from the editor: image -> normal image, PDF -> ```pdf block (see render.ts).
          const path = target.trim().slice(UPLOAD_PREFIX.length);
          const url = uploadUrl(path);
          if (!url) return "*(file non disponibile)*";
          const name = (path.split("/").pop() ?? "").replace(/-[0-9a-f]{8}\.\w+$/, "").replace(/-/g, " ");
          if (isPdfPath(path)) return `\n\n\`\`\`pdf\n${url}\n${alias ?? name}\n\`\`\`\n\n`;
          const extra = [heading, alias].filter(Boolean).join("|");
          return `![${escapeLabel(extra ? `${name}|${extra}` : name)}](<${url}>)`;
        }

        if (bang === "!") {
          // Embed: images map to /img/user/..., anything else degrades to a link.
          const imageUrl = lookupImage(vault.images, target);
          // <...> lets the destination contain parentheses safely.
          // The part after "|" (size, position, alias) travels in the alt text; see imageOptions.ts.
          const extra = [heading, alias].filter(Boolean).join("|"); // "#right" and "|right" both work
          if (imageUrl) return `![${escapeLabel(extra ? `${base}|${extra}` : base)}](<${encodeMarkdownPath(imageUrl)}>)`;
        }

        const found = vault.resolve(target);
        const shown = displayTitle(linkLabel(base, found));
        const label = escapeLabel(alias ?? (heading ? `${shown} > ${heading}` : shown));
        if (!found) return `[${label}](# "wikilink-dead")`;

        const anchor = heading ? "#" + new GithubSlugger().slug(heading) : "";
        const url = found.isHome ? "/" : found.url;
        return `[${label}](${url}${anchor} "wikilink")`;
      },
    );
  });
}
