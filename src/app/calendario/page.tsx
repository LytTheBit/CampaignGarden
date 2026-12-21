import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import NoteShell from "@/components/NoteShell";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { collectCalendarData, itemsForMonth, latestSession, type DayItem, type ItemKind } from "@/lib/calendar/items";
import {
  CAMPAIGN_YEAR,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  DAY_NOTE_FOLDER,
  MONTHS,
  MONTH_NOTE_FOLDER,
  SEASONS,
  WEEKDAYS,
  WEEKS_PER_MONTH,
  formatYear,
  monthName,
  seasonName,
  shiftMonth,
} from "@/lib/calendar/harret";

export const metadata: Metadata = { title: "Calendario di Harret" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<ItemKind, string> = {
  sessione: "Sessione",
  evento: "Evento",
  festa: "Festa",
  compleanno: "Compleanno",
};
const KIND_ORDER: ItemKind[] = ["sessione", "evento", "festa", "compleanno"];
const MAX_YEARS = 5;

const intParam = (v: string | string[] | undefined) => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) ? n : null;
};
const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function Legend() {
  return (
    <ul className="cal-legend" aria-label="Legenda">
      {KIND_ORDER.map((k) => (
        <li key={k}>
          <span className={`cal-dot cal-${k}`} /> {KIND_LABEL[k]}
        </li>
      ))}
    </ul>
  );
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const viewer = await getViewer();
  const vault = await getVault(viewer.role);
  const data = collectCalendarData(vault);
  const last = latestSession(data);

  // Opens on the last session (in story time); with no dated session yet, on the campaign's year.
  const rawMonth = intParam(params.m);
  const yearParam = intParam(params.a);
  const year = yearParam !== null && Math.abs(yearParam) <= 99999 ? yearParam : (last?.date.y ?? CAMPAIGN_YEAR);
  const month = rawMonth && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : yearParam === null ? (last?.date.m ?? 1) : 1;
  const yearView = text(params.v) === "anno";
  const years = Math.min(MAX_YEARS, Math.max(1, intParam(params.n) ?? 1));

  const monthHref = (y: number, m: number) => `/calendario?a=${y}&m=${m}`;
  const yearHref = (y: number, n = years) => `/calendario?v=anno&a=${y}&n=${n}`;

  const tabs = (
    <nav className="cal-tabs" aria-label="Vista">
      <Link href={monthHref(year, month)} className={yearView ? "" : "is-active"}>
        Mese
      </Link>
      <Link href={yearHref(year)} className={yearView ? "is-active" : ""}>
        Anni
      </Link>
      {last && (
        <Link href={monthHref(last.date.y, last.date.m)} className="cal-last" title={`${last.note.title} · ${last.date.d} ${monthName(last.date.m)} ${formatYear(last.date.y)}`}>
          Ultima sessione
        </Link>
      )}
    </nav>
  );

  // ---------------------------------------------------------------- several years at a glance
  if (yearView) {
    const shown = Array.from({ length: years }, (_, i) => year + i);
    return (
      <NoteShell viewer={viewer} tree={vault.tree} wide>
        <h1 className="page-title">Calendario di Harret</h1>
        {tabs}

        <div className="cal-head">
          <Link className="button button-small button-secondary" href={yearHref(year - years)} aria-label="Anni precedenti">
            ‹
          </Link>
          <div className="cal-title">
            <h2>{years === 1 ? formatYear(year) : `${formatYear(shown[0])} – ${formatYear(shown[shown.length - 1])}`}</h2>
          </div>
          <Link className="button button-small button-secondary" href={yearHref(year + years)} aria-label="Anni successivi">
            ›
          </Link>
        </div>

        <div className="cal-controls">
          <span className="cal-controls-label">Anni mostrati</span>
          <span className="cal-pills">
            {Array.from({ length: MAX_YEARS }, (_, i) => i + 1).map((n) => (
              <Link key={n} href={yearHref(year, n)} className={n === years ? "is-active" : ""}>
                {n}
              </Link>
            ))}
          </span>
          <form className="cal-jump" action="/calendario" method="get">
            <input type="hidden" name="v" value="anno" />
            <input type="hidden" name="n" value={years} />
            <label>
              Da anno
              <input type="number" name="a" defaultValue={year} />
            </label>
            <button type="submit" className="button button-small">
              Vai
            </button>
          </form>
        </div>
        <Legend />

        {shown.map((y) => {
          const perMonth = Array.from({ length: 12 }, (_, i) => itemsForMonth(data, y, i + 1));
          return (
            <section key={y} className="cal-year">
              <h3 className="cal-year-title">{formatYear(y)}</h3>
              <div className="cal-seasons">
                {SEASONS.map((season, si) => (
                  <div key={season} className="cal-season">
                    <h4>{season}</h4>
                    <div className="cal-minis">
                      {[si * 2 + 1, si * 2 + 2].map((m) => {
                        const items = perMonth[m - 1];
                        return (
                          <div key={m} className="cal-mini">
                            <p className="cal-mini-title">
                              <Link href={monthHref(y, m)}>{monthName(m)}</Link>
                            </p>
                            <div className="cal-mini-grid">
                              {WEEKDAYS.map((w) => (
                                <span key={w} className="cal-mini-wd" title={w}>
                                  {w[0]}
                                </span>
                              ))}
                              {Array.from({ length: DAYS_PER_MONTH }, (_, i) => i + 1).map((d) => {
                                const here = items.get(d);
                                if (!here?.length) return <span key={d} className="cal-mini-day">{d}</span>;
                                // Several things on one day: the cell is split into stripes, one per item.
                                const colors = [...new Set(here.map((x) => x.color))].slice(0, 4);
                                const background =
                                  colors.length === 1
                                    ? colors[0]
                                    : `linear-gradient(115deg, ${colors.map((c, i) => `${c} ${(i * 100) / colors.length}% ${((i + 1) * 100) / colors.length}%`).join(", ")})`;
                                return (
                                  <Link
                                    key={d}
                                    href={monthHref(y, m)}
                                    style={{ background }}
                                    className="cal-mini-day has-items"
                                    title={`${d} ${monthName(m)}: ${here.map((x) => x.label).join(", ")}`}
                                  >
                                    {d}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </NoteShell>
    );
  }

  // ---------------------------------------------------------------- one month
  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  const items = itemsForMonth(data, year, month);
  const monthNote = vault.resolve(MONTH_NOTE_FOLDER + monthName(month));
  const dayNote = (i: number) => vault.resolve(DAY_NOTE_FOLDER + WEEKDAYS[i]);
  const allItems = [...items.entries()].sort(([a], [b]) => a - b);
  const days = Array.from({ length: DAYS_PER_MONTH }, (_, i) => i + 1);
  void WEEKS_PER_MONTH;
  void DAYS_PER_WEEK;

  return (
    <NoteShell viewer={viewer} tree={vault.tree} wide>
      <h1 className="page-title">Calendario di Harret</h1>
      {tabs}

      <div className="cal-head">
        <Link className="button button-small button-secondary" href={monthHref(year - 1, month)} aria-label="Anno precedente" title="Anno precedente">
          «
        </Link>
        <Link className="button button-small button-secondary" href={monthHref(prev.y, prev.m)} aria-label="Mese precedente" title="Mese precedente">
          ‹
        </Link>
        <div className="cal-title">
          <h2>
            {monthNote ? <Link href={monthNote.url}>{monthName(month)}</Link> : monthName(month)} <span>{formatYear(year)}</span>
          </h2>
          <p>
            {month}° mese · {seasonName(month)}
          </p>
        </div>
        <Link className="button button-small button-secondary" href={monthHref(next.y, next.m)} aria-label="Mese successivo" title="Mese successivo">
          ›
        </Link>
        <Link className="button button-small button-secondary" href={monthHref(year + 1, month)} aria-label="Anno successivo" title="Anno successivo">
          »
        </Link>
      </div>

      <div className="cal-controls">
        <span className="cal-pills" aria-label="Mesi dell'anno">
          {MONTHS.map((name, i) => (
            <Link key={name} href={monthHref(year, i + 1)} className={i + 1 === month ? "is-active" : ""}>
              {name}
            </Link>
          ))}
        </span>
        <form className="cal-jump" action="/calendario" method="get">
          <input type="hidden" name="m" value={month} />
          <input type="number" name="a" defaultValue={year} aria-label="Anno" />
          <button type="submit" className="button button-small">
            Vai
          </button>
        </form>
      </div>
      <Legend />

      <div className="cal-grid" role="grid" aria-label={`${monthName(month)} ${formatYear(year)}`}>
        {WEEKDAYS.map((name, i) => {
          const note = dayNote(i);
          return (
            <div key={name} className="cal-weekday" role="columnheader">
              {note ? <Link href={note.url}>{name}</Link> : name}
            </div>
          );
        })}
        {days.map((d) => {
          const here = items.get(d) ?? [];
          return (
            <div key={d} className={`cal-day${here.length ? " has-items" : ""}`} role="gridcell">
              <span className="cal-num">{d}</span>
              <ul>
                {here.map((it, i) => (
                  <li key={i} className={`cal-chip cal-${it.kind}`} style={{ "--c": it.color } as CSSProperties}>
                    <Link href={it.href} title={`${KIND_LABEL[it.kind]}: ${it.label}${it.detail ? ` (${it.detail})` : ""}`}>
                      {it.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <h2 className="section-title">In questo mese</h2>
      {allItems.length === 0 ? (
        <p>Niente in programma: nessuna sessione, evento, festa o compleanno.</p>
      ) : (
        <ul className="cal-list">
          {allItems.flatMap(([d, list]) =>
            list.map((it: DayItem, i) => (
              <li key={`${d}-${i}`}>
                <strong>
                  {d} {monthName(month)}
                </strong>{" "}
                · <span className={`cal-tag cal-${it.kind}`} style={{ "--c": it.color } as CSSProperties}>{KIND_LABEL[it.kind]}</span> <Link href={it.href}>{it.label}</Link>
                {it.detail ? <span className="hint"> — {it.detail}</span> : null}
              </li>
            )),
          )}
        </ul>
      )}
    </NoteShell>
  );
}
