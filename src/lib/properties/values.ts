import type { FieldType } from "./schema";
import { formatGameDate, formatGameDay, parseGameDate, parseGameDay, serializeGameDate, serializeGameDay } from "@/lib/calendar/harret";

export const WIKILINK_INLINE = /\[\[([^\]|#]+?)(?:#[^\]|]+?)?(?:\|([^\]]+?))?\]\]/g;

/** Accepts 2026-11-15, 15/11/2026 and JS dates (what YAML makes of an unquoted ISO date). */
export function toIsoDate(raw: unknown): string | undefined {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.toISOString().slice(0, 10);
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  let y: string, m: string, d: string;
  let hit = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(s);
  if (hit) [, y, m, d] = hit;
  else if ((hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) [, d, m, y] = hit;
  else return undefined;
  const month = Number(m), day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

const TRUE_WORDS = new Set(["true", "vero", "sì", "si", "s", "yes", "y", "on", "1"]);
const FALSE_WORDS = new Set(["false", "falso", "no", "n", "off", "0"]);

/** Understands real booleans and the words used in notes ("Sì", "No", "true"...). null = not a yes/no value. */
export function toBool(raw: unknown): boolean | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1 ? true : v === 0 ? false : null;
  if (typeof v !== "string") return null;
  const w = v.trim().toLowerCase();
  return TRUE_WORDS.has(w) ? true : FALSE_WORDS.has(w) ? false : null;
}

export const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.every(isEmpty));

/** Flattens arrays and drops empty entries. */
export function itemsOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw.flatMap(itemsOf);
  return isEmpty(raw) ? [] : [raw];
}

/** Plain text of a value ("[[Folder/Page|Alias]]" -> "Alias"), for diffs, lists and cells. */
export function valueToText(raw: unknown, type?: FieldType): string {
  const items = itemsOf(raw);
  return items
    .map((v) => {
      if (type === "date" || v instanceof Date) {
        const iso = toIsoDate(v);
        if (iso) return formatDate(iso);
      }
      if (type === "gdate") {
        const g = parseGameDate(v);
        if (g) return formatGameDate(g);
        const day = parseGameDay(typeof v === "string" ? v : "");
        if (day) return formatGameDay(day);
      }
      if (type === "gday") {
        const g = parseGameDay(typeof v === "string" ? v : "");
        if (g) return formatGameDay(g);
      }
      if (type === "bool" || typeof v === "boolean") {
        const b = toBool(v);
        if (b !== null) return b ? "Sì" : "No";
      }
      return String(v).replace(WIKILINK_INLINE, (_, target: string, alias?: string) =>
        (alias ?? target.split("/").pop() ?? target).trim(),
      );
    })
    .join(", ");
}

/** The value as it would be stored for a field of this type (null = empty). Used to compare edits. */
export function canonical(raw: unknown, type: FieldType): unknown {
  const items = itemsOf(raw);
  if (items.length === 0) return null;
  switch (type) {
    case "number": {
      const n = Number(items[0]);
      return Number.isFinite(n) ? n : null;
    }
    case "bool":
      return toBool(items[0]) === true;
    case "date":
      return toIsoDate(items[0]) ?? String(items[0]);
    case "gdate": {
      const g = parseGameDate(items[0]);
      if (g) return serializeGameDate(g);
      const day = parseGameDay(typeof items[0] === "string" ? items[0] : "");
      return day ? serializeGameDay(day) : String(items[0]);
    }
    case "gday": {
      const g = parseGameDay(typeof items[0] === "string" ? items[0] : "");
      return g ? serializeGameDay(g) : String(items[0]);
    }
    case "link":
      return String(items[0]).trim();
    case "links":
      return items.map((i) => String(i).trim()).filter(Boolean);
    default:
      return items.length > 1 ? items.map(String).join(", ") : String(items[0]);
  }
}

/** Turns what an HTML form sends back into a stored value. */
export function coerceFormValue(input: string | undefined, type: FieldType): unknown {
  if (type === "bool") return input === "on" || input === "true";
  const text = (input ?? "").trim();
  if (!text) return null;
  if (type === "links") {
    try {
      const arr = JSON.parse(text);
      return Array.isArray(arr) ? arr.map((x) => String(x).trim()).filter(Boolean) : null;
    } catch {
      return null;
    }
  }
  if (type === "link") {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) return arr.length ? String(arr[0]).trim() : null;
    } catch {
      /* plain text, handled below */
    }
    return text;
  }
  return canonical(text, type);
}

/** Deep-converts Date objects (from YAML) to "YYYY-MM-DD" so notes are plain JSON. */
export function normalizeDates<T>(value: T): T {
  if (value instanceof Date) return (value.toISOString().slice(0, 10) as unknown) as T;
  if (Array.isArray(value)) return value.map(normalizeDates) as unknown as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalizeDates(v)])) as T;
  }
  return value;
}
