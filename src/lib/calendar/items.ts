import type { Note } from "@/lib/content/types";
import type { Vault } from "@/lib/content/vault";
import { normKey, templateName } from "@/lib/properties/schema";
import { itemsOf, toBool } from "@/lib/properties/values";
import {
  DAYS_PER_MONTH,
  dayInYearlyRange,
  parseGameDay,
  parseLooseDate,
  toOrdinal,
  type GameDate,
  type GameDay,
} from "./harret";

export type ItemKind = "sessione" | "evento" | "festa" | "compleanno";

export interface DayItem {
  kind: ItemKind;
  label: string;
  href: string;
  /** Extra line: "giorno 2 di 3", "compie 21 anni"... */
  detail?: string;
  /** This item's own colour: the hue of its kind, shifted a little per page so they can be told apart. */
  color: string;
}

const BASE_HUE: Record<ItemKind, number> = { sessione: 2, evento: 208, festa: 38, compleanno: 132 };

/** Same page, same colour: the kind sets the hue, the page name nudges hue and lightness. */
export function itemColor(kind: ItemKind, key: string): string {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = BASE_HUE[kind] + ((h % 9) - 4) * 4; // +-16 degrees
  const light = 40 + ((h >>> 4) % 4) * 5; // 40..55 %
  const sat = 58 + ((h >>> 8) % 3) * 8; // 58..74 %
  return `hsl(${hue} ${sat}% ${light}%)`;
}

interface Span {
  note: Note;
  kind: "sessione" | "evento";
  start: GameDate;
  end: GameDate;
}
interface Feast {
  note: Note;
  from: GameDay;
  to: GameDay;
}
interface Birthday {
  note: Note;
  at: GameDay;
  birthYear: number | null;
}

export interface CalendarData {
  spans: Span[];
  feasts: Feast[];
  birthdays: Birthday[];
}

/** Reads a frontmatter value whatever the key's capitalisation. */
function prop(note: Note, key: string): unknown {
  const wanted = normKey(key);
  for (const [k, v] of Object.entries(note.frontmatter)) if (normKey(k) === wanted) return v;
  return undefined;
}
const first = (raw: unknown) => itemsOf(raw)[0];

/** Picks sessions, events, feasts and birthdays out of the pages the viewer may see. */
export function collectCalendarData(vault: Vault): CalendarData {
  const spans: Span[] = [];
  const feasts: Feast[] = [];
  const birthdays: Birthday[] = [];

  for (const note of vault.notes) {
    const type = normKey(templateName(note.frontmatter) ?? "");

    // "Data di inizio" / "Data di fine" (older pages: "Inizio in game" / "Fine in game"); "Ricorrente"
    // makes the event repeat every year (older pages: "Data annuale" / "Fine annuale").
    const startRaw = first(prop(note, "Data di inizio")) ?? first(prop(note, "Inizio in game")) ?? first(prop(note, "Data annuale"));
    const endRaw = first(prop(note, "Data di fine")) ?? first(prop(note, "Fine in game")) ?? first(prop(note, "Fine annuale"));
    const start = parseLooseDate(startRaw);
    if (start) {
      const end = parseLooseDate(endRaw) ?? start;
      const recurring = toBool(prop(note, "Ricorrente")) || (prop(note, "Data annuale") !== undefined && prop(note, "Data di inizio") === undefined);
      if (recurring) {
        feasts.push({ note, from: { m: start.m, d: start.d }, to: { m: end.m, d: end.d } });
      } else if (start.y !== null) {
        const from = { y: start.y, m: start.m, d: start.d };
        let to = { y: end.y ?? start.y, m: end.m, d: end.d };
        if (toOrdinal(to) < toOrdinal(from)) to = from;
        spans.push({ note, kind: type.startsWith("sessione") ? "sessione" : "evento", start: from, end: to });
      }
    }

    if (type === "pg") {
      const at = parseGameDay(first(prop(note, "Compleanno")));
      if (at) {
        const year = Number(first(prop(note, "Anno di nascita")));
        birthdays.push({ note, at, birthYear: Number.isFinite(year) ? year : null });
      }
    }
  }

  // A session often has both a summary and a transcript with the same dates: show one.
  const seen = new Set<string>();
  const unique = spans
    .sort((a, b) => Number(/riassunto/i.test(b.note.title)) - Number(/riassunto/i.test(a.note.title)))
    .filter((s) => {
      if (s.kind !== "sessione") return true;
      const key = [String(first(prop(s.note, "Campagna")) ?? ""), String(first(prop(s.note, "Sessione numero")) ?? s.note.path)].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  return { spans: unique, feasts, birthdays };
}

/** What happens on each day (1-30) of the given month. */
export function itemsForMonth(data: CalendarData, y: number, m: number): Map<number, DayItem[]> {
  const out = new Map<number, DayItem[]>();
  const add = (d: number, item: DayItem) => out.set(d, [...(out.get(d) ?? []), item]);
  const href = (n: Note) => (n.isHome ? "/" : n.url);

  for (let d = 1; d <= DAYS_PER_MONTH; d++) {
    const here = toOrdinal({ y, m, d });
    for (const s of data.spans) {
      const a = toOrdinal(s.start), b = toOrdinal(s.end);
      if (here < a || here > b) continue;
      add(d, {
        kind: s.kind,
        label: s.note.title,
        href: href(s.note),
        detail: b > a ? `giorno ${here - a + 1} di ${b - a + 1}` : undefined,
        color: itemColor(s.kind, s.note.path),
      });
    }
    for (const f of data.feasts) {
      if (dayInYearlyRange(f.from, f.to, m, d)) add(d, { kind: "festa", label: f.note.title, href: href(f.note), color: itemColor("festa", f.note.path) });
    }
    for (const b of data.birthdays) {
      if (b.at.m !== m || b.at.d !== d) continue;
      const age = b.birthYear !== null ? y - b.birthYear : null;
      add(d, {
        kind: "compleanno",
        label: `Compleanno di ${b.note.title}`,
        href: href(b.note),
        detail: age !== null && age > 0 ? `compie ${age} anni` : undefined,
        color: itemColor("compleanno", b.note.path),
      });
    }
  }
  return out;
}

/** The session that ends last in in-game time (what "Ultima sessione" opens). */
export function latestSession(data: CalendarData): { note: Note; date: GameDate } | null {
  let best: Span | null = null;
  for (const s of data.spans) {
    if (s.kind === "sessione" && (!best || toOrdinal(s.end) > toOrdinal(best.end))) best = s;
  }
  return best ? { note: best.note, date: best.end } : null;
}
