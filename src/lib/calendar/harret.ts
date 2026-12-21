/**
 * The calendar of Harret.
 *   - Year 0 is the fall of the Empire: years are "D.I." (after) and "P.I." (before the Empire's fall).
 *   - 12 months of 30 days, one per god/constellation; every month is 5 "seimane" of 6 days.
 *   - 6 seasons of 2 months each; 6 weekdays, each inspired by a wandering planet.
 *   - Every month has exactly 5 whole weeks, so day N of any month is always the same weekday.
 */

export const MONTHS = [
  "Primembre",
  "Duembre",
  "Triembre",
  "Quattuembre",
  "Quintembre",
  "Seitembre",
  "Settobre",
  "Ottembre",
  "Novobre",
  "Decatobre",
  "Undecembre",
  "Dodicembre",
] as const;

export const SEASONS = [
  "Stagione Piovosa",
  "Stagione Rigogliosa",
  "Stagione Radiosa",
  "Stagione Afosa",
  "Stagione Ventosa",
  "Stagione Ombrosa",
] as const;

export const WEEKDAYS = ["Geliordì", "Sylvarì", "Lumarì", "Ignarì", "Ventharì", "Noctharì"] as const;

/** The year the campaign is in (D.I.): where the calendar opens when no session has a date yet. */
export const CAMPAIGN_YEAR = 1227;

export const DAYS_PER_MONTH = 30;
export const DAYS_PER_WEEK = WEEKDAYS.length;
export const WEEKS_PER_MONTH = DAYS_PER_MONTH / DAYS_PER_WEEK;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS.length;

/** Where the calendar's pages live in the vault (links from the calendar view). */
export const MONTH_NOTE_FOLDER = "Lore/Tempo/Mesi/";
export const DAY_NOTE_FOLDER = "Lore/Tempo/Giorni/";

export interface GameDate {
  y: number; // year; 0 = fall of the Empire, negative = P.I.
  m: number; // 1-12
  d: number; // 1-30
}
/** A day of the year without the year: birthdays, feasts. */
export interface GameDay {
  m: number;
  d: number;
}

const inRange = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
const validDay = (m: number, d: number) => inRange(m, 1, MONTHS.length) && inRange(d, 1, DAYS_PER_MONTH);

/** "13/11/1227", "13-11-1227" or "1227-11-13" (year may be negative: "13/11/-40"). */
export function parseGameDate(raw: unknown): GameDate | null {
  if (typeof raw !== "string") {
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
      // YAML turns an unquoted 1227-11-13 into a Date.
      const y = raw.getUTCFullYear(), m = raw.getUTCMonth() + 1, d = raw.getUTCDate();
      return validDay(m, d) ? { y, m, d } : null;
    }
    return null;
  }
  const s = raw.trim();
  let hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](-?\d{1,5})$/.exec(s);
  if (hit) {
    const [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
    return validDay(m, d) ? { y, m, d } : null;
  }
  hit = /^(-?\d{1,5})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (hit) {
    const [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
    return validDay(m, d) ? { y, m, d } : null;
  }
  return null;
}

/** A date whose year may be missing ("11/11" for a yearly event, "11/11/1227" for a one-off one). */
export interface LooseDate {
  y: number | null;
  m: number;
  d: number;
}
export function parseLooseDate(raw: unknown): LooseDate | null {
  const full = parseGameDate(raw);
  if (full) return full;
  const day = parseGameDay(raw);
  return day ? { y: null, m: day.m, d: day.d } : null;
}

/** "13/11" (day/month). Also accepts a full date and drops the year. */
export function parseGameDay(raw: unknown): GameDay | null {
  if (typeof raw !== "string") return null;
  const hit = /^\s*(\d{1,2})[/.-](\d{1,2})\s*$/.exec(raw);
  if (hit) {
    const [d, m] = [Number(hit[1]), Number(hit[2])];
    return validDay(m, d) ? { m, d } : null;
  }
  const full = parseGameDate(raw);
  return full ? { m: full.m, d: full.d } : null;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The way dates are stored in the notes. */
export const serializeGameDate = (t: GameDate) => `${pad(t.d)}/${pad(t.m)}/${t.y}`;
export const serializeGameDay = (t: GameDay) => `${pad(t.d)}/${pad(t.m)}`;

export function formatYear(y: number): string {
  if (y === 0) return "Anno 0";
  return y > 0 ? `${y} D.I.` : `${-y} P.I.`;
}

export const weekdayIndex = (d: number) => (d - 1) % DAYS_PER_WEEK;
export const weekdayName = (d: number) => WEEKDAYS[weekdayIndex(d)];
export const weekOfMonth = (d: number) => Math.floor((d - 1) / DAYS_PER_WEEK) + 1;
export const seasonIndex = (m: number) => Math.floor((m - 1) / 2);
export const seasonName = (m: number) => SEASONS[seasonIndex(m)];
export const monthName = (m: number) => MONTHS[m - 1];

/** "Ignarì 13 Novobre 1227 D.I." / "13 Novobre" without a year. */
export function formatGameDate(t: GameDate, opts: { weekday?: boolean } = {}): string {
  const base = `${t.d} ${monthName(t.m)} ${formatYear(t.y)}`;
  return opts.weekday ? `${weekdayName(t.d)} ${base}` : base;
}
export const formatGameDay = (t: GameDay) => `${t.d} ${monthName(t.m)}`;

/** Day number counted from year 0 (for ordering and ranges). */
export const toOrdinal = (t: GameDate) => t.y * DAYS_PER_YEAR + (t.m - 1) * DAYS_PER_MONTH + (t.d - 1);
export const dayOfYear = (t: GameDay) => (t.m - 1) * DAYS_PER_MONTH + t.d; // 1..360

/** Previous / next month, wrapping over the year. */
export function shiftMonth(y: number, m: number, delta: 1 | -1): { y: number; m: number } {
  const n = m + delta;
  if (n < 1) return { y: y - 1, m: MONTHS.length };
  if (n > MONTHS.length) return { y: y + 1, m: 1 };
  return { y, m: n };
}

/** True when the yearly range [from, to] (it may wrap past the end of the year) holds the day. */
export function dayInYearlyRange(from: GameDay, to: GameDay, m: number, d: number): boolean {
  const s = dayOfYear(from), e = dayOfYear(to), x = dayOfYear({ m, d });
  return s <= e ? x >= s && x <= e : x >= s || x <= e;
}
