import { displayTitle } from "@/lib/content/title";
import { placeholderUrl } from "@/lib/content/placeholder";
import type { Note } from "@/lib/content/types";
import { placeOf, type Vault } from "@/lib/content/vault";

/**
 * A small part of Obsidian's Dataview, run on the server so the pages built with it keep working:
 *
 *   ```dataview
 *   TABLE WITHOUT ID (Immagine) as " ", file.link as "Campagna"
 *   FROM "Campagne"
 *   WHERE contains(tags, "Campagna") AND dg-publish = true
 *   SORT file.name ASC
 *   ```
 *
 * Supported: TABLE [WITHOUT ID] / LIST, FROM ("folder", #tag, and/or/-, parentheses), WHERE, SORT, LIMIT;
 * expressions with = != < > <= >=, and/or/!, + - * /, [[links]] and the functions contains, icontains,
 * startswith, endswith, length, lower, upper, default, choice. GROUP BY, FLATTEN, TASK, CALENDAR and
 * dataviewjs are not run: the master sees a warning where they stand, everybody else nothing.
 */

const BLOCK = /^```dataview[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;
const BLOCK_JS = /^```dataviewjs[ \t]*\n[\s\S]*?\n```[ \t]*$/gm;

class DataviewError extends Error {}

interface Link {
  link: string; // target as written, e.g. "Folder/Page" or "Page"
  display?: string;
}
type Value = string | number | boolean | null | Link | Value[];
const isLink = (v: unknown): v is Link => typeof v === "object" && v !== null && !Array.isArray(v) && "link" in v;

// ------------------------------------------------------------------ tokenizer
type Tok = { t: "str" | "num" | "id" | "link" | "tag" | "op" | "p" | "end"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== '"') { if (src[j] === "\\" && j + 1 < src.length) j++; s += src[j++]; }
      if (j >= src.length) throw new DataviewError("Virgolette non chiuse.");
      out.push({ t: "str", v: s }); i = j + 1; continue;
    }
    if (src.startsWith("[[", i)) {
      const j = src.indexOf("]]", i);
      if (j < 0) throw new DataviewError("Link [[...]] non chiuso.");
      out.push({ t: "link", v: src.slice(i + 2, j) }); i = j + 2; continue;
    }
    if (c === "#" && /[\p{L}\p{N}_/-]/u.test(src[i + 1] ?? "")) {
      let j = i + 1;
      while (j < src.length && /[\p{L}\p{N}_/-]/u.test(src[j])) j++;
      out.push({ t: "tag", v: src.slice(i + 1, j) }); i = j; continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      out.push({ t: "num", v: src.slice(i, j) }); i = j; continue;
    }
    if (/[\p{L}_]/u.test(c)) {
      // names may contain "-" and dots (file.name, dg-publish)
      let j = i;
      while (j < src.length && /[\p{L}\p{N}_.\-]/u.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j).replace(/[.\-]+$/, "") });
      i += out[out.length - 1].v.length; continue;
    }
    const two = src.slice(i, i + 2);
    if (["!=", "<=", ">=", "==", "&&", "||"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    if ("=<>!+-*/&|".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if ("(),[]".includes(c)) { out.push({ t: "p", v: c }); i++; continue; }
    throw new DataviewError(`Carattere non supportato: ${c}`);
  }
  out.push({ t: "end", v: "" });
  return out;
}

// ------------------------------------------------------------------ expressions
type Expr =
  | { k: "lit"; v: Value }
  | { k: "field"; name: string }
  | { k: "call"; name: string; args: Expr[] }
  | { k: "index"; a: Expr; key: Expr }
  | { k: "bin"; op: string; a: Expr; b: Expr }
  | { k: "not"; a: Expr }
  | { k: "neg"; a: Expr };

class Parser {
  private i = 0;
  constructor(private toks: Tok[]) {}
  private peek = () => this.toks[this.i];
  private next = () => this.toks[this.i++];
  private isOp(...ops: string[]) { const t = this.peek(); return t.t === "op" && ops.includes(t.v); }
  private isWord(...w: string[]) { const t = this.peek(); return t.t === "id" && w.includes(t.v.toLowerCase()); }

  parseAll(): Expr {
    const e = this.or();
    if (this.peek().t !== "end") throw new DataviewError(`Espressione non capita vicino a "${this.peek().v}".`);
    return e;
  }
  private or(): Expr {
    let a = this.and();
    while (this.isOp("|", "||") || this.isWord("or")) { this.next(); a = { k: "bin", op: "or", a, b: this.and() }; }
    return a;
  }
  private and(): Expr {
    let a = this.cmp();
    while (this.isOp("&", "&&") || this.isWord("and")) { this.next(); a = { k: "bin", op: "and", a, b: this.cmp() }; }
    return a;
  }
  private cmp(): Expr {
    let a = this.add();
    while (this.isOp("=", "==", "!=", "<", ">", "<=", ">=")) {
      const op = this.next().v;
      a = { k: "bin", op: op === "==" ? "=" : op, a, b: this.add() };
    }
    return a;
  }
  private add(): Expr {
    let a = this.mul();
    while (this.isOp("+", "-")) { const op = this.next().v; a = { k: "bin", op, a, b: this.mul() }; }
    return a;
  }
  private mul(): Expr {
    let a = this.unary();
    while (this.isOp("*", "/")) { const op = this.next().v; a = { k: "bin", op, a, b: this.unary() }; }
    return a;
  }
  private unary(): Expr {
    if (this.isOp("!")) { this.next(); return { k: "not", a: this.unary() }; }
    if (this.isOp("-")) { this.next(); return { k: "neg", a: this.unary() }; }
    return this.primary();
  }
  private primary(): Expr {
    let e = this.atom();
    // x["key"]: a property of a page (this["Anno di nascita"], [[Dati]]["Anno corrente"])
    while (this.peek().t === "p" && this.peek().v === "[") {
      this.next();
      const key = this.or();
      if (!(this.peek().t === "p" && this.peek().v === "]")) throw new DataviewError('Manca "]".');
      this.next();
      e = { k: "index", a: e, key };
    }
    return e;
  }
  private atom(): Expr {
    const t = this.next();
    if (t.t === "num") return { k: "lit", v: Number(t.v) };
    if (t.t === "str") return { k: "lit", v: t.v };
    if (t.t === "link") { const [target, display] = t.v.split("|"); return { k: "lit", v: { link: target.trim(), display } }; }
    if (t.t === "p" && t.v === "(") {
      const e = this.or();
      if (!(this.peek().t === "p" && this.peek().v === ")")) throw new DataviewError("Manca una parentesi chiusa.");
      this.next();
      return e;
    }
    if (t.t === "id") {
      const low = t.v.toLowerCase();
      if (low === "true" || low === "false") return { k: "lit", v: low === "true" };
      if (low === "null") return { k: "lit", v: null };
      if (this.peek().t === "p" && this.peek().v === "(") {
        this.next();
        const args: Expr[] = [];
        if (!(this.peek().t === "p" && this.peek().v === ")")) {
          do args.push(this.or()); while (this.peek().t === "p" && this.peek().v === "," && this.next());
        }
        if (!(this.peek().t === "p" && this.peek().v === ")")) throw new DataviewError(`Manca ")" dopo ${t.v}(...`);
        this.next();
        return { k: "call", name: low, args };
      }
      return { k: "field", name: t.v };
    }
    throw new DataviewError(`Espressione non capita vicino a "${t.v}".`);
  }
}
const parseExpr = (src: string) => new Parser(tokenize(src)).parseAll();

// ------------------------------------------------------------------ evaluation
const normKey = (s: string) => s.normalize("NFC").trim().toLowerCase().replace(/[\s_]+/g, "-");
const stripTag = (t: string) => t.replace(/^#/, "");

function toValue(raw: unknown): Value {
  if (raw === undefined || raw === null) return null;
  if (Array.isArray(raw)) return raw.map(toValue);
  if (typeof raw === "string") {
    const m = /^\[\[([^\]]+)\]\]$/.exec(raw.trim());
    if (m) { const [target, display] = m[1].replace(/\\\|/g, "|").split("|"); return { link: target.trim(), display }; }
    return raw;
  }
  if (typeof raw === "number" || typeof raw === "boolean") return raw;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw);
}

interface Ctx {
  note: Note; // the page the expression runs on (a row of a query, or the page itself)
  current: Note; // `this`: the page that holds the query
  vault: Vault;
}

function field(name: string, ctx: Ctx): Value {
  if (name === "this") return { link: ctx.current.path, display: displayTitle(ctx.current.title) };
  if (name.startsWith("this.")) return field(name.slice(5), { ...ctx, note: ctx.current });
  const note = ctx.note;
  if (name.toLowerCase().startsWith("file.")) {
    const f = name.slice(5).toLowerCase();
    const place = placeOf(note);
    switch (f) {
      case "name": return note.title;
      case "link": return { link: note.path, display: displayTitle(note.title) };
      case "path": return place + ".md";
      case "folder": return place.split("/").slice(0, -1).join("/");
      case "tags": return note.tags.map((t) => "#" + stripTag(t));
      case "ext": return "md";
      // "2026-12-13 19:42" (Italian time): sorts correctly as text, and reads well in a table.
      case "mtime":
      case "ctime": return note.updated ? new Date(note.updated).toLocaleString("sv-SE", { timeZone: "Europe/Rome" }).slice(0, 16) : null;
      case "aliases": return note.aliases;
      default: return null;
    }
  }
  if (normKey(name) === "tags") return note.tags.map(stripTag);
  if (normKey(name) === "aliases") return note.aliases;
  let found: Value = null;
  if (name in note.frontmatter) found = toValue(note.frontmatter[name]);
  else {
    const want = normKey(name);
    for (const [k, v] of Object.entries(note.frontmatter)) if (normKey(k) === want) (found = toValue(v));
  }
  // A page without picture shows the placeholder of its type (cards, infobox expressions).
  if ((found === null || found === "") && normKey(name) === "immagine") return `![](${placeholderUrl(note)})`;
  return found;
}

const targetName = (l: Link) => (l.link.split("/").pop() ?? l.link).normalize("NFC").trim().toLowerCase();
function sameLink(a: Link, b: Link, vault: Vault): boolean {
  const ra = vault.resolve(a.link), rb = vault.resolve(b.link);
  if (ra && rb) return ra.path === rb.path;
  return targetName(a) === targetName(b);
}

function text(v: Value): string {
  if (v === null) return "";
  if (Array.isArray(v)) return v.map(text).join(", ");
  if (isLink(v)) {
    if (v.display !== undefined) return v.display;
    // Like Obsidian's Dataview, a link to a section reads "Page > Section", so that
    // contains(string(Affiliazioni), this.file.name + " > Studenti") finds [[Page#Studenti]].
    return (v.link.split("/").pop() ?? v.link).replace("#", " > ");
  }
  return String(v);
}

function equal(a: Value, b: Value, vault: Vault): boolean {
  if (isLink(a) && isLink(b)) return sameLink(a, b, vault);
  if (Array.isArray(a)) return a.some((x) => equal(x, b, vault));
  if (Array.isArray(b)) return b.some((x) => equal(a, x, vault));
  if (isLink(a) || isLink(b)) return false;
  if (typeof a === "string" && typeof b === "string") return a === b;
  return a === b;
}

function compare(a: Value, b: Value): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // empty values go last
  if (b === null) return -1;
  const na = Number(text(a)), nb = Number(text(b));
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (text(a) !== "" && text(b) !== "" && Number.isFinite(na) && Number.isFinite(nb) && !isLink(a) && !isLink(b)) return na - nb;
  return text(a).localeCompare(text(b), "it", { numeric: true, sensitivity: "base" });
}

const truthy = (v: Value) => !(v === null || v === false || v === 0 || v === "" || (Array.isArray(v) && v.length === 0));

function evaluate(e: Expr, ctx: Ctx): Value {
  switch (e.k) {
    case "lit": return e.v;
    case "field": return field(e.name, ctx);
    case "index": {
      const base = evaluate(e.a, ctx), key = text(evaluate(e.key, ctx));
      if (isLink(base)) {
        const page = base.link === ctx.current.path ? ctx.current : ctx.vault.resolve(base.link);
        return page ? field(key, { ...ctx, note: page }) : null;
      }
      return null;
    }
    case "not": return !truthy(evaluate(e.a, ctx));
    case "neg": return -Number(evaluate(e.a, ctx));
    case "bin": {
      if (e.op === "and") return truthy(evaluate(e.a, ctx)) && truthy(evaluate(e.b, ctx));
      if (e.op === "or") return truthy(evaluate(e.a, ctx)) || truthy(evaluate(e.b, ctx));
      const a = evaluate(e.a, ctx), b = evaluate(e.b, ctx);
      switch (e.op) {
        case "=": return equal(a, b, ctx.vault);
        case "!=": return !equal(a, b, ctx.vault);
        case "<": return compare(a, b) < 0;
        case ">": return compare(a, b) > 0;
        case "<=": return compare(a, b) <= 0;
        case ">=": return compare(a, b) >= 0;
        case "+": return typeof a === "number" && typeof b === "number" ? a + b : text(a) + text(b);
        case "-": case "*": case "/": {
          // arithmetic on a missing value is a missing value
          if (a === null || b === null) return null;
          const x = Number(text(a)), y = Number(text(b));
          return e.op === "-" ? x - y : e.op === "*" ? x * y : x / y;
        }
      }
      return null;
    }
    case "call": {
      const args = e.args.map((a) => evaluate(a, ctx));
      const [x, y] = args;
      switch (e.name) {
        case "contains":
          if (Array.isArray(x)) return x.some((i) => equal(i, y ?? null, ctx.vault));
          // a single link against a link: contains(Template, [[Sessione - riassunto]]) means "is that page"
          if (isLink(x ?? null) && isLink(y ?? null)) return equal(x ?? null, y ?? null, ctx.vault);
          if (typeof x === "string" && isLink(y ?? null)) return x.includes(text(y ?? null));
          return typeof x === "string" && typeof y === "string" ? x.includes(y) : false;
        case "icontains":
          if (Array.isArray(x)) return x.some((i) => text(i).toLowerCase() === text(y ?? null).toLowerCase());
          return text(x ?? null).toLowerCase().includes(text(y ?? null).toLowerCase());
        case "econtains":
          return Array.isArray(x) ? x.some((i) => equal(i, y ?? null, ctx.vault)) : x === y;
        case "startswith": return text(x ?? null).startsWith(text(y ?? null));
        case "endswith": return text(x ?? null).endsWith(text(y ?? null));
        case "length": return Array.isArray(x) ? x.length : text(x ?? null).length;
        case "lower": return text(x ?? null).toLowerCase();
        case "upper": return text(x ?? null).toUpperCase();
        case "default": return x === null || x === undefined ? (y ?? null) : x;
        case "string": return x === null || x === undefined ? "" : text(x);
        case "number": {
          if (typeof x === "number") return x;
          const m = /-?\d+(?:\.\d+)?/.exec(text(x ?? null));
          return m ? Number(m[0]) : null;
        }
        case "round": return typeof x === "number" ? Math.round(x) : null;
        case "floor": return typeof x === "number" ? Math.floor(x) : null;
        case "ceil": return typeof x === "number" ? Math.ceil(x) : null;
        case "min": case "max": {
          const nums = args.flatMap((a) => (Array.isArray(a) ? a : [a])).map((a) => Number(text(a))).filter(Number.isFinite);
          return nums.length ? Math[e.name](...nums) : null;
        }
        case "join": return Array.isArray(x) ? x.map(text).join(y === undefined || y === null ? ", " : text(y)) : text(x ?? null);
        case "choice": return truthy(x ?? null) ? (args[1] ?? null) : (args[2] ?? null);
        default: throw new DataviewError(`Funzione non supportata: ${e.name}()`);
      }
    }
  }
}

// ------------------------------------------------------------------ query
/** Splits the query on its top-level keywords (outside quotes, [[links]] and parentheses). */
function clauses(src: string): Map<string, string> {
  const KEYWORDS = ["table", "list", "task", "calendar", "from", "where", "sort", "limit", "group", "flatten"];
  const marks: { kw: string; at: number; end: number }[] = [];
  let depth = 0, quote = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"') quote = !quote;
    if (quote) continue;
    if (src.startsWith("[[", i)) { const j = src.indexOf("]]", i); if (j > 0) { i = j + 1; continue; } }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (depth !== 0 || (i > 0 && /[\p{L}\p{N}_.\-]/u.test(src[i - 1]))) continue;
    const m = /^([A-Za-z]+)(?![\p{L}\p{N}_.\-])/u.exec(src.slice(i));
    if (m && KEYWORDS.includes(m[1].toLowerCase())) marks.push({ kw: m[1].toLowerCase(), at: i, end: i + m[1].length });
  }
  const out = new Map<string, string>();
  marks.forEach((m, n) => out.set(m.kw, src.slice(m.end, marks[n + 1]?.at ?? src.length).trim()));
  return out;
}

function splitTop(src: string, sep = ","): string[] {
  const parts: string[] = [];
  let depth = 0, quote = false, last = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"') quote = !quote;
    if (quote) continue;
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === sep && depth === 0) { parts.push(src.slice(last, i)); last = i + 1; }
  }
  parts.push(src.slice(last));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** FROM: "folder", #tag, combined with and/or/-/parentheses. */
function parseSource(src: string): (note: Note) => boolean {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const word = (w: string) => peek().t === "id" && peek().v.toLowerCase() === w;
  const orExpr = (): ((n: Note) => boolean) => {
    let a = andExpr();
    while (word("or") || (peek().t === "op" && peek().v === "|")) { i++; const l = a, r = andExpr(); a = (n) => l(n) || r(n); }
    return a;
  };
  const andExpr = (): ((n: Note) => boolean) => {
    let a = atom();
    while (word("and") || (peek().t === "op" && peek().v === "&")) { i++; const l = a, r = atom(); a = (n) => l(n) && r(n); }
    return a;
  };
  const atom = (): ((n: Note) => boolean) => {
    const t = toks[i++];
    if (t.t === "op" && (t.v === "-" || t.v === "!")) { const inner = atom(); return (n) => !inner(n); }
    if (t.t === "p" && t.v === "(") { const e = orExpr(); i++; return e; }
    if (t.t === "str") {
      const folder = t.v.replace(/^\/+|\/+$/g, "").normalize("NFC").toLowerCase();
      if (folder === "") return () => true;
      // a folder, or a single page ("Folder/Page" without .md)
      return (n) => {
        const place = placeOf(n).normalize("NFC").toLowerCase();
        return place.startsWith(folder + "/") || place === folder.replace(/\.md$/, "");
      };
    }
    if (t.t === "tag") {
      const tag = t.v.toLowerCase();
      return (n) => n.tags.some((x) => { const y = stripTag(x).toLowerCase(); return y === tag || y.startsWith(tag + "/"); });
    }
    throw new DataviewError(`FROM non capito vicino a "${t.v}".`);
  };
  if (src.trim() === "") return () => true;
  const fn = orExpr();
  if (peek().t !== "end") throw new DataviewError(`FROM non capito vicino a "${peek().v}".`);
  return fn;
}

const escapeCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n+/g, " ");

function cell(v: Value): string {
  if (v === null) return "";
  if (Array.isArray(v)) return v.map(cell).filter(Boolean).join(", ");
  if (isLink(v)) {
    const label = v.display ?? (v.link.split("/").pop() ?? v.link);
    return escapeCell(`[[${v.link}|${label}]]`);
  }
  return escapeCell(String(v));
}

export function runQuery(src: string, current: Note, vault: Vault): string {
  const parts = clauses(src);
  for (const unsupported of ["group", "flatten", "task", "calendar"]) {
    if (parts.has(unsupported)) throw new DataviewError(`${unsupported.toUpperCase()} non è supportato.`);
  }
  const kind = parts.has("table") ? "table" : parts.has("list") ? "list" : null;
  if (!kind) throw new DataviewError("Serve TABLE o LIST.");

  const source = parseSource(parts.get("from") ?? "");
  const where = parts.has("where") ? parseExpr(parts.get("where") as string) : null;
  const limit = parts.has("limit") ? Number(parts.get("limit")) : Infinity;
  const sorts = splitTop(parts.get("sort") ?? "").map((s) => {
    const m = /^(.*?)(?:\s+(asc|ascending|desc|descending))?$/is.exec(s) as RegExpExecArray;
    return { expr: parseExpr(m[1]), desc: /^desc/i.test(m[2] ?? "") };
  });

  let rows = vault.notes.filter((n) => source(n));
  rows = rows.filter((n) => !where || truthy(evaluate(where, { note: n, current, vault })));
  if (sorts.length === 0) sorts.push({ expr: parseExpr("file.name"), desc: false });
  rows = [...rows].sort((a, b) => {
    for (const s of sorts) {
      const va = evaluate(s.expr, { note: a, current, vault });
      const vb = evaluate(s.expr, { note: b, current, vault });
      // empty values stay at the end whatever the direction
      if ((va === null) !== (vb === null)) return va === null ? 1 : -1;
      const c = compare(va, vb);
      if (c !== 0) return s.desc ? -c : c;
    }
    return 0;
  });
  if (Number.isFinite(limit)) rows = rows.slice(0, limit);

  const head = (parts.get(kind) ?? "").trim();
  const withoutId = /^without\s+id\b/i.test(head);
  const rest = head.replace(/^without\s+id\b/i, "").trim();

  if (kind === "list") {
    const expr = rest ? parseExpr(rest) : null;
    return rows
      .map((n) => {
        const link = cell({ link: n.path, display: displayTitle(n.title) });
        const extra = expr ? cell(evaluate(expr, { note: n, current, vault })) : "";
        return withoutId && expr ? `- ${extra}` : `- ${link}${extra ? ": " + extra : ""}`;
      })
      .join("\n");
  }

  const cols = splitTop(rest).map((c) => {
    const m = /^([\s\S]*?)\s+as\s+("(?:[^"]*)"|\S+)\s*$/i.exec(c);
    const exprSrc = m ? m[1] : c;
    const name = m ? m[2].replace(/^"|"$/g, "") : exprSrc.replace(/^\((.*)\)$/, "$1");
    return { name, expr: parseExpr(exprSrc) };
  });
  if (!withoutId) cols.unshift({ name: "File", expr: parseExpr("file.link") });
  if (cols.length === 0) throw new DataviewError("TABLE senza colonne.");

  const header = `| ${cols.map((c) => escapeCell(c.name) || " ").join(" | ")} |`;
  const divider = `| ${cols.map(() => "---").join(" | ")} |`;
  const body = rows.map((n) => `| ${cols.map((c) => cell(evaluate(c.expr, { note: n, current, vault }))).join(" | ")} |`);
  return [header, divider, ...body].join("\n");
}

/** Replaces ```dataview blocks with the table / list they describe. */
export function expandDataview(md: string, current: Note, vault: Vault): string {
  const warn = (msg: string, code: string) =>
    vault.role === "master" ? `> [!warning] Dataview: ${msg}\n> Questa query non viene eseguita sul sito.\n\n\`\`\`text\n${code}\n\`\`\`` : "";
  return md
    .replace(BLOCK, (_all, code: string) => {
      try {
        return "\n" + runQuery(code, current, vault) + "\n";
      } catch (err) {
        return warn(err instanceof DataviewError ? err.message : "errore imprevisto.", code);
      }
    })
    .replace(BLOCK_JS, (all) => warn("dataviewjs non è supportato.", all.replace(/^```dataviewjs\n|\n```$/g, "")));
}

/**
 * Inline expressions: `= this.Nome`, `= this["Anno di nascita"]`, `= choice(...)` are replaced by their
 * value (Obsidian shows the value in reading view). `this` is the page itself. Text only: no code blocks.
 */
export function expandInlineDataview(md: string, current: Note, vault: Vault): string {
  return md.replace(/`= ([^`\n]+)`/g, (all, src: string) => {
    try {
      return cell(evaluate(parseExpr(src), { note: current, current, vault }));
    } catch {
      return vault.role === "master" ? all : ""; // the master keeps seeing what could not be run
    }
  });
}
