import { getNoteTypes, type FieldDef, type FieldType, type NoteType } from "./schema";
import { canonical, coerceFormValue, itemsOf, toBool, toIsoDate } from "./values";
import { parseGameDate, parseGameDay, serializeGameDate, serializeGameDay } from "@/lib/calendar/harret";

/** Fields the current person may change from the web (images are not editable here). */
export function editableFields(type: NoteType | undefined, isMaster: boolean): FieldDef[] {
  if (!type) return [];
  return type.fields.filter((f) => f.type !== "image" && (isMaster || (!f.readonly && !f.masterOnly)));
}

/** What the editor form sent: key -> coerced value (null = emptied). Fields not rendered are absent. */
export function readProps(formData: FormData, type: NoteType | undefined, isMaster: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of editableFields(type, isMaster)) {
    if (f.type === "bool") {
      if (formData.has(`propseen:${f.key}`)) out[f.key] = formData.get(`prop:${f.key}`) === "on";
    } else if (formData.has(`prop:${f.key}`)) {
      out[f.key] = coerceFormValue(String(formData.get(`prop:${f.key}`) ?? ""), f.type);
    }
  }
  return out;
}

const same = (a: unknown, b: unknown, type: FieldType) =>
  type === "bool" ? (toBool(a) === true) === (toBool(b) === true) : JSON.stringify(canonical(a, type)) === JSON.stringify(canonical(b, type));

/** Only the properties that really changed compared with the current frontmatter. */
export function diffProps(
  current: Record<string, unknown>,
  submitted: Record<string, unknown>,
  type: NoteType | undefined,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(submitted)) {
    const field = type?.fields.find((f) => f.key === key);
    if (!field) continue;
    if (!same(current[key], value, field.type)) patch[key] = value;
  }
  return patch;
}

export type FormValue = string | boolean | string[];

/** Frontmatter values as the form inputs need them. */
export function initialFormValues(frontmatter: Record<string, unknown>, fields: FieldDef[]): Record<string, FormValue> {
  const out: Record<string, FormValue> = {};
  for (const f of fields) {
    const items = itemsOf(frontmatter[f.key]);
    if (f.type === "bool") out[f.key] = toBool(items[0]) === true;
    else if (f.type === "link" || f.type === "links") out[f.key] = items.map(String);
    else if (f.type === "date") out[f.key] = items.length ? (toIsoDate(items[0]) ?? "") : "";
    else if (f.type === "gdate") {
      // a full date, or just day/month (the year is optional: yearly events)
      const g = items.length ? parseGameDate(items[0]) : null;
      const day = !g && items.length ? parseGameDay(typeof items[0] === "string" ? items[0] : "") : null;
      out[f.key] = g ? serializeGameDate(g) : day ? serializeGameDay(day) : "";
    } else if (f.type === "gday") {
      const g = items.length ? parseGameDay(typeof items[0] === "string" ? items[0] : "") : null;
      out[f.key] = g ? serializeGameDay(g) : "";
    }
    else out[f.key] = items.map(String).join(", ");
  }
  return out;
}

export interface TypeView {
  name: string;
  label: string;
  fields: { key: string; type: FieldType }[];
}

/** Serializable description of the page types, for the "new page" form. */
export function typeViews(isMaster: boolean): TypeView[] {
  return [...getNoteTypes().values()]
    .map((t) => ({
      name: t.name,
      label: t.label,
      fields: editableFields(t, isMaster).map((f) => ({ key: f.key, type: f.type })),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
}

/** Pages offered by the link pickers; `unique` says whether the bare title identifies the page. */
export function noteOptions(notes: { title: string; path: string }[]): { title: string; path: string; unique: boolean }[] {
  const count = new Map<string, number>();
  notes.forEach((n) => count.set(n.title.toLowerCase(), (count.get(n.title.toLowerCase()) ?? 0) + 1));
  return notes
    .map((n) => ({ title: n.title, path: n.path, unique: count.get(n.title.toLowerCase()) === 1 }))
    .sort((a, b) => a.title.localeCompare(b.title, "it"));
}
