import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

// "gdate" = a date of the in-game calendar (13/11/1227), "gday" = a yearly day without the year (13/11).
export type FieldType = "text" | "number" | "date" | "gdate" | "gday" | "bool" | "link" | "links" | "image";
const FIELD_TYPES: FieldType[] = ["text", "number", "date", "gdate", "gday", "bool", "link", "links", "image"];

export interface FieldDef {
  key: string;
  type: FieldType;
  readonly: boolean;
  masterOnly: boolean;
}
export interface NoteType {
  name: string;
  label: string;
  /** Tabler icon name (see config/icons.yaml), or null. */
  icon: string | null;
  fields: FieldDef[];
}

export const normKey = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/** "[[0-Template/Off game/Campagna|x]]" -> "Campagna" */
export function templateName(frontmatter: Record<string, unknown>): string | null {
  // "Tipo" and "Template" are interchangeable: both name the page type.
  let raw = frontmatter.Template ?? frontmatter.template ?? frontmatter.Tipo ?? frontmatter.tipo;
  if (Array.isArray(raw)) raw = raw[0];
  if (typeof raw !== "string") return null;
  const inner = raw.replace(/^\s*\[\[|\]\]\s*$/g, "").split("|")[0].split("#")[0];
  const last = inner.split("/").pop()?.trim();
  return last ? last : null;
}

function parseField(entry: unknown): FieldDef | null {
  if (typeof entry === "string") return { key: entry, type: "text", readonly: false, masterOnly: false };
  if (!entry || typeof entry !== "object") return null;
  const [key, spec] = Object.entries(entry as Record<string, unknown>)[0] ?? [];
  if (!key) return null;
  if (typeof spec === "string") {
    return { key, type: FIELD_TYPES.includes(spec as FieldType) ? (spec as FieldType) : "text", readonly: false, masterOnly: false };
  }
  const s = (spec ?? {}) as Record<string, unknown>;
  return {
    key,
    type: FIELD_TYPES.includes(s.type as FieldType) ? (s.type as FieldType) : "text",
    readonly: s.readonly === true,
    masterOnly: s.masterOnly === true,
  };
}

let cache: Map<string, NoteType> | undefined;

/** All page types from config/note-types.yaml, keyed by normalised name. */
export function getNoteTypes(): Map<string, NoteType> {
  if (cache) return cache;
  const out = new Map<string, NoteType>();
  try {
    const file = path.join(process.cwd(), "config", "note-types.yaml");
    const doc = (yaml.load(fs.readFileSync(file, "utf8")) ?? {}) as {
      types?: Record<string, { label?: string; icon?: string; extends?: string; fields?: unknown[] }>;
    };
    const raw = doc.types ?? {};
    const resolve = (name: string, seen: string[] = []): FieldDef[] => {
      const t = raw[name];
      if (!t || seen.includes(name)) return [];
      const inherited = t.extends ? resolve(t.extends, [...seen, name]) : [];
      const own = (t.fields ?? []).map(parseField).filter((f): f is FieldDef => f !== null);
      const byKey = new Map(inherited.map((f) => [f.key, f]));
      own.forEach((f) => byKey.set(f.key, f));
      return [...byKey.values()];
    };
    for (const [name, t] of Object.entries(raw)) {
      const icon = typeof t.icon === "string" && t.icon.trim() ? t.icon.trim() : t.extends ? raw[t.extends]?.icon ?? null : null;
      out.set(normKey(name), { name, label: t.label ?? name, icon: icon ?? null, fields: resolve(name) });
    }
  } catch (err) {
    console.error("[note-types] could not read config/note-types.yaml:", err);
  }
  cache = out;
  return out;
}

export function typeOf(frontmatter: Record<string, unknown>): NoteType | undefined {
  const name = templateName(frontmatter);
  return name ? getNoteTypes().get(normKey(name)) : undefined;
}
