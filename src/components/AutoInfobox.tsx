import Link from "next/link";
import type { ReactNode } from "react";
import type { Note } from "@/lib/content/types";
import { GithubSlugger, type Vault } from "@/lib/content/vault";
import { encodeMarkdownPath } from "@/lib/content/slug";
import { linkLabel } from "@/lib/content/rename";
import { placeholderUrl } from "@/lib/content/placeholder";
import { lookupImage } from "@/lib/content/images";
import { typeOf, type FieldDef } from "@/lib/properties/schema";
import { formatDate, itemsOf, toBool, toIsoDate } from "@/lib/properties/values";
import { formatGameDate, formatGameDay, parseGameDate, parseGameDay } from "@/lib/calendar/harret";

const LINK_RE = /\[\[([^\]|#]+?)(?:#([^\]|]+?))?(?:\|([^\]]+?))?\]\]/g;

/** Text with [[wikilinks]] turned into links (dead ones are dimmed, never linked). */
function InlineText({ text, vault }: { text: string; vault: Vault }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const [whole, target, heading, alias] = m;
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const found = vault.resolve(target);
    const label = (alias ?? linkLabel((target.split("/").pop() ?? target).trim(), found)).trim();
    if (found) {
      const anchor = heading ? "#" + new GithubSlugger().slug(heading) : "";
      nodes.push(
        <Link key={m.index} href={(found.isHome ? "/" : found.url) + anchor} className="wikilink">
          {label}
        </Link>,
      );
    } else {
      nodes.push(
        <span key={m.index} className="wikilink-dead" title="Pagina non ancora scritta">
          {label}
        </span>,
      );
    }
    last = m.index + whole.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <>{nodes}</>;
}

function renderItem(raw: unknown, field: FieldDef, vault: Vault): ReactNode {
  if (field.type === "bool" || typeof raw === "boolean") {
    const b = toBool(raw);
    if (b !== null) return b ? "Sì" : "No";
  }
  if (field.type === "date") {
    const iso = toIsoDate(raw);
    if (iso) return formatDate(iso);
  }
  if (field.type === "gdate") {
    const g = parseGameDate(raw);
    if (g) return formatGameDate(g, { weekday: true });
    const day = parseGameDay(typeof raw === "string" ? raw : "");
    if (day) return formatGameDay(day);
  }
  if (field.type === "gday") {
    const g = parseGameDay(typeof raw === "string" ? raw : "");
    if (g) return formatGameDay(g);
  }
  return <InlineText text={String(raw)} vault={vault} />;
}

/** The image of a note: "![[file.png]]", "![alt](/img/...)" or a plain path. */
function imageSource(raw: unknown, vault: Vault): string | null {
  const text = itemsOf(raw)[0];
  if (typeof text !== "string") return null;
  const embed = /!\[\[([^\]|]+)/.exec(text);
  if (embed) {
    const url = lookupImage(vault.images, embed[1]);
    return url ? encodeMarkdownPath(url) : null;
  }
  const md = /!\[[^\]]*\]\(([^)]+(?:\([^)]*\)[^)]*)*)\)/.exec(text);
  if (md) return md[1];
  return /^(\/|https?:\/\/)/.test(text) ? text : null;
}

/**
 * Wikipedia-style side panel drawn from the page's properties, for pages whose Template
 * is described in config/note-types.yaml. A hand-written infobox in the page wins.
 */
export default function AutoInfobox({ note, vault }: { note: Note; vault: Vault }) {
  const type = typeOf(note.frontmatter);
  if (!type || /^\s*>\s*\[!infobox/m.test(note.body)) return null;
  // `infobox: false` in the page hides it, `infobox: true` forces it (even with only a picture).
  const setting = note.frontmatter.infobox;
  if (setting === false || String(setting).toLowerCase() === "false") return null;
  const forced = setting === true || String(setting).toLowerCase() === "true";

  const imageField = type.fields.find((f) => f.type === "image");
  const rawImage = imageField ? note.frontmatter[imageField.key] : undefined;
  let image = imageField ? imageSource(rawImage, vault) : null;
  // The page already shows this picture in its text: do not repeat it in the panel.
  const fileName = /!\[\[([^\]|]+)/.exec(String(itemsOf(rawImage)[0] ?? ""))?.[1]?.split("/").pop()?.toLowerCase();
  if (image && fileName && note.body.toLowerCase().includes(fileName)) image = null;
  // No picture of its own: the placeholder of this type of page.
  else if (!image && imageField && itemsOf(rawImage).length === 0) image = placeholderUrl(note);
  const rows = type.fields
    .filter((f) => f.type !== "image")
    .map((f) => ({ field: f, items: itemsOf(note.frontmatter[f.key]) }))
    .filter((r) => r.items.length > 0);
  // Automatic panels only when there is something to list besides the picture.
  if (rows.length === 0 && !forced) return null;
  if (!image && rows.length === 0) return null;

  return (
    <aside className="infobox infobox-right" aria-label={`Scheda: ${note.title}`}>
      <h1>{note.title}</h1>
      <p className="infobox-type">{type.label}</p>
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={note.title} loading="lazy" />
      )}
      {rows.length > 0 && (
        <table>
          <tbody>
            {rows.map(({ field, items }) => (
              <tr key={field.key}>
                <td>{field.key}</td>
                <td>
                  {items.length === 1 ? (
                    renderItem(items[0], field, vault)
                  ) : (
                    <ul className="prop-list">
                      {items.map((it, i) => (
                        <li key={i}>{renderItem(it, field, vault)}</li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </aside>
  );
}
