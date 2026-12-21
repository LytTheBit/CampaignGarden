"use client";

import { useId, useState } from "react";
import type { FormValue, TypeView } from "@/lib/properties/form";
import { DAYS_PER_MONTH, MONTHS, parseGameDate, parseGameDay, serializeGameDate, serializeGameDay } from "@/lib/calendar/harret";

export interface NoteOption {
  title: string;
  path: string;
  unique: boolean;
}

interface FieldView {
  key: string;
  type: string;
}

interface Props {
  /** Fields of the page's type (existing pages). */
  fields?: FieldView[];
  initial?: Record<string, FormValue>;
  /** "New page": let the person pick a type; fields follow the choice. */
  types?: TypeView[];
  noteOptions: NoteOption[];
}

const labelOf = (link: string) => {
  const m = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/.exec(link);
  return m ? (m[2] ?? m[1].split("/").pop() ?? m[1]).trim() : link;
};

/** Chips + a search box over the existing pages; the value is sent as a JSON list of [[links]]. */
function LinkField({ name, multiple, initial, options }: { name: string; multiple: boolean; initial: string[]; options: NoteOption[] }) {
  const listId = useId();
  const [items, setItems] = useState<string[]>(initial);
  const [text, setText] = useState("");

  function add() {
    const t = text.trim();
    if (!t) return;
    let link = t;
    if (!t.startsWith("[[")) {
      const hit = options.find((o) => o.title.toLowerCase() === t.toLowerCase());
      link = hit ? (hit.unique ? `[[${hit.title}]]` : `[[${hit.path}|${hit.title}]]`) : `[[${t}]]`;
    }
    setItems((prev) => (multiple ? (prev.includes(link) ? prev : [...prev, link]) : [link]));
    setText("");
  }

  return (
    <div className="link-field">
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      {items.length > 0 && (
        <ul className="chips">
          {items.map((it) => (
            <li key={it}>
              {labelOf(it)}
              <button type="button" onClick={() => setItems((prev) => prev.filter((x) => x !== it))} aria-label={`Rimuovi ${labelOf(it)}`}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {(multiple || items.length === 0) && (
        <div className="link-add">
          <input
            type="text"
            list={listId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="Cerca una pagina…"
          />
          <datalist id={listId}>
            {options.map((o) => (
              <option key={o.path} value={o.title} label={o.path} />
            ))}
          </datalist>
          <button type="button" className="button button-small button-secondary" onClick={add}>
            Aggiungi
          </button>
        </div>
      )}
    </div>
  );
}

/** Day + month (+ year) of the in-game calendar; sent as one "DD/MM[/YYYY]" text (empty if incomplete). */
function GameDateField({ name, label, initial, withYear }: { name: string; label: string; initial: string; withYear: boolean }) {
  const start = withYear ? parseGameDate(initial) : parseGameDay(initial);
  const [d, setD] = useState(start ? String(start.d) : "");
  const [m, setM] = useState(start ? String(start.m) : "");
  const [y, setY] = useState(start && "y" in start ? String(start.y) : "");

  const day = Number(d), month = Number(m), year = Number(y);
  const complete = Number.isInteger(day) && day >= 1 && day <= DAYS_PER_MONTH && month >= 1 && month <= 12 && d !== "" && m !== "";
  let value = "";
  // the year is optional: without it the date is a day of the year (yearly events)
  if (complete && withYear && y !== "" && Number.isInteger(year)) value = serializeGameDate({ y: year, m: month, d: day });
  else if (complete) value = serializeGameDay({ m: month, d: day });

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <input type="hidden" name={name} value={value} />
      <div className="gdate-inputs">
        <input type="number" min={1} max={DAYS_PER_MONTH} placeholder="Giorno" aria-label={`${label}: giorno`} value={d} onChange={(e) => setD(e.target.value)} />
        <select aria-label={`${label}: mese`} value={m} onChange={(e) => setM(e.target.value)}>
          <option value="">Mese</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
        {withYear && (
          <input type="number" placeholder="Anno (D.I.)" aria-label={`${label}: anno`} value={y} onChange={(e) => setY(e.target.value)} />
        )}
      </div>
      {withYear && <span className="hint">Anno facoltativo (vuoto per gli eventi ricorrenti). Prima della caduta dell&apos;Impero: numeri negativi (P.I.).</span>}
    </div>
  );
}

function Field({ field, value, options }: { field: FieldView; value: FormValue | undefined; options: NoteOption[] }) {
  const name = `prop:${field.key}`;
  switch (field.type) {
    case "bool":
      return (
        <label className="check-field">
          <input type="hidden" name={`propseen:${field.key}`} value="1" />
          <input type="checkbox" name={name} defaultChecked={value === true} />
          {field.key}
        </label>
      );
    case "gdate":
    case "gday":
      return <GameDateField name={name} label={field.key} initial={typeof value === "string" ? value : ""} withYear={field.type === "gdate"} />;
    case "link":
    case "links":
      return (
        <div className="field">
          <span className="field-label">{field.key}</span>
          <LinkField name={name} multiple={field.type === "links"} initial={Array.isArray(value) ? value : []} options={options} />
        </div>
      );
    default:
      return (
        <label className="field">
          <span className="field-label">{field.key}</span>
          <input
            type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
            step={field.type === "number" ? "any" : undefined}
            name={name}
            defaultValue={typeof value === "string" ? value : ""}
          />
        </label>
      );
  }
}

export default function PropertiesForm({ fields, initial = {}, types, noteOptions }: Props) {
  const [typeName, setTypeName] = useState("");
  const current = types?.find((t) => t.name === typeName);
  const shown = types ? (current?.fields ?? []) : (fields ?? []);
  if (!types && shown.length === 0) return null;

  return (
    <fieldset className="properties-form">
      <legend>Proprietà</legend>
      {types && (
        <label className="field">
          <span className="field-label">Tipo di pagina</span>
          <select name="template" value={typeName} onChange={(e) => setTypeName(e.target.value)}>
            <option value="">Nessuno (solo testo)</option>
            {types.map((t) => (
              <option key={t.name} value={t.name}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {shown.length > 0 && (
        <div className="properties-grid">
          {shown.map((f) => (
            // The key includes the type so switching type resets the inputs.
            <Field key={`${typeName}:${f.key}`} field={f} value={initial[f.key]} options={noteOptions} />
          ))}
        </div>
      )}
    </fieldset>
  );
}
