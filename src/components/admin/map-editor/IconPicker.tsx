"use client";

import { useRef } from "react";
import { DEFAULT_ICON, MAP_ICONS, iconById } from "@/lib/maps/icons";

interface Props {
  /** The icon set on this item, if any. */
  value?: string;
  /** Icon drawn when `value` is empty (the tag's icon or the default). */
  fallback?: string;
  onChange: (id: string | undefined) => void;
  /** Label of the "no own icon" button, e.g. "come il tag". */
  resetLabel: string;
}

const Svg = ({ markup, size }: { markup: string; size: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />
);

/** Collapsed: shows the current icon. Click it to see the others (same behaviour as the colour field). */
export default function IconPicker({ value, fallback, onChange, resetLabel }: Props) {
  const box = useRef<HTMLDetailsElement>(null);
  const shownId = value ?? fallback ?? DEFAULT_ICON;
  const shown = iconById(shownId);
  const close = () => { if (box.current) box.current.open = false; };

  return (
    <details ref={box} className="icon-field">
      <summary title="Cambia icona">
        <span className="icon-current"><Svg markup={shown.svg} size={20} /></span>
        <span>{shown.label}{!value ? ` (${resetLabel})` : ""}</span>
      </summary>
      <div className="icon-grid" role="listbox" aria-label="Icona">
        {MAP_ICONS.map((icon) => (
          <button key={icon.id} type="button" role="option" aria-selected={shownId === icon.id} title={icon.label} className="icon-cell"
            onClick={() => { onChange(icon.id); close(); }}>
            <Svg markup={icon.svg} size={22} />
          </button>
        ))}
      </div>
      <button type="button" className="link-button" disabled={!value} onClick={() => { onChange(undefined); close(); }}>
        {resetLabel}
      </button>
    </details>
  );
}
