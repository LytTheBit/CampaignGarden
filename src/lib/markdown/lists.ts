import type { Note } from "@/lib/content/types";
import type { Vault } from "@/lib/content/vault";
import { normKey, templateName, typeOf } from "@/lib/properties/schema";
import { itemsOf, toIsoDate, valueToText } from "@/lib/properties/values";

const LIST_BLOCK = /^```lista[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm;
const RESERVED = new Set(["tipo", "ordina", "mostra", "limite", "formato"]);

const escapeCell = (s: string) => s.replace(/\|/g, "\\|");

/** Reads a frontmatter value regardless of the key's capitalisation. */
function prop(note: Note, key: string): unknown {
  const wanted = normKey(key);
  for (const [k, v] of Object.entries(note.frontmatter)) if (normKey(k) === wanted) return v;
  return undefined;
}

function matchesFilter(candidate: Note, key: string, want: string, current: Note, vault: Vault): boolean {
  const linkMatch = /^\[\[([^\]|#]+)/.exec(want);
  const target = want === "this" ? current : linkMatch ? vault.resolve(linkMatch[1]) : undefined;
  // A link to a page that does not exist yet still matches by its page name (never by the alias).
  const linkLabel = linkMatch ? (linkMatch[1].split("/").pop() ?? linkMatch[1]) : want;
  const literal = (target ? target.title : linkLabel).trim().toLowerCase();

  for (const item of itemsOf(prop(candidate, key))) {
    const inner = /\[\[([^\]|#]+)/.exec(String(item));
    if (inner && target) {
      const resolved = vault.resolve(inner[1]);
      if (resolved && resolved.path === target.path) return true;
    }
    if (valueToText(item).trim().toLowerCase() === literal) return true;
  }
  return false;
}

/** Numbers sort as numbers, dates as dates, everything else as Italian text. */
function compareValues(a: unknown, b: unknown): number {
  const ta = valueToText(a), tb = valueToText(b);
  const na = Number(itemsOf(a)[0]), nb = Number(itemsOf(b)[0]);
  if (itemsOf(a).length && itemsOf(b).length && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  const da = toIsoDate(itemsOf(a)[0]), db = toIsoDate(itemsOf(b)[0]);
  if (da && db) return da.localeCompare(db);
  return ta.localeCompare(tb, "it", { numeric: true });
}

/**
 * ```lista
 * tipo: Sessione - riassunto      (required: the Template of the pages to list)
 * Campagna: this                  (filter: property = this page, a [[link]] or a text)
 * ordina: Sessione numero         (prefix with - for descending)
 * mostra: Sessione numero, Data sessione
 * limite: 20
 * formato: tabella | elenco
 * ```
 * becomes a Markdown table (or bullet list) of the pages the viewer is allowed to see.
 */
export function expandLists(md: string, current: Note, vault: Vault): string {
  return md.replace(LIST_BLOCK, (_all, block: string) => {
    const opts = new Map<string, string>();
    const filters: [string, string][] = [];
    for (const line of block.split("\n")) {
      const m = /^\s*([^:]+?)\s*:\s*(.+?)\s*$/.exec(line);
      if (!m) continue;
      if (RESERVED.has(m[1].toLowerCase())) opts.set(m[1].toLowerCase(), m[2]);
      else filters.push([m[1], m[2]]);
    }

    const tipo = opts.get("tipo");
    if (!tipo) return "*(lista: manca la riga «tipo»)*";

    let rows = vault.notes.filter(
      (n) =>
        n.path !== current.path &&
        normKey(templateName(n.frontmatter) ?? "") === normKey(tipo) &&
        filters.every(([k, v]) => matchesFilter(n, k, v, current, vault)),
    );

    const sortBy = opts.get("ordina");
    if (sortBy) {
      const desc = sortBy.startsWith("-");
      const key = sortBy.replace(/^-/, "").trim();
      rows = [...rows].sort((a, b) => (desc ? -1 : 1) * compareValues(prop(a, key), prop(b, key)));
    } else {
      rows = [...rows].sort((a, b) => a.title.localeCompare(b.title, "it", { numeric: true }));
    }
    const limit = Number(opts.get("limite"));
    if (Number.isFinite(limit) && limit > 0) rows = rows.slice(0, limit);
    if (rows.length === 0) return "*Nessuna pagina trovata.*";

    const columns = (opts.get("mostra") ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    const cell = (n: Note, key: string) => {
      const raw = prop(n, key);
      const fieldType = typeOf(n.frontmatter)?.fields.find((f) => normKey(f.key) === normKey(key))?.type;
      // Keep wikilinks as links, format everything else (dates, booleans...).
      return itemsOf(raw)
        .map((v) => (typeof v === "string" && v.includes("[[") ? v : valueToText(v, fieldType)))
        .join(", ");
    };

    if ((opts.get("formato") ?? "").toLowerCase() === "elenco") {
      return rows
        .map((n) => {
          const extra = columns.map((c) => cell(n, c)).filter(Boolean).join(" · ");
          return `- [[${n.path}|${n.title}]]${extra ? ` — ${extra}` : ""}`;
        })
        .join("\n");
    }

    const header = `| Pagina | ${columns.map(escapeCell).join(" | ")}${columns.length ? " |" : ""}`.replace(/\| $/, "|");
    const divider = `|${" --- |".repeat(columns.length + 1)}`;
    const body = rows.map(
      (n) => `| [[${n.path}\\|${n.title}]] |${columns.map((c) => ` ${escapeCell(cell(n, c))} |`).join("")}`,
    );
    return [header, divider, ...body].join("\n");
  });
}
