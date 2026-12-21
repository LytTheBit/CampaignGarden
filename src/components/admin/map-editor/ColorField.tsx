"use client";

import { useRef } from "react";
import { HUES, SHADES, paletteName } from "@/lib/maps/palette";

interface Props {
  /** The colour set on this item, if any. */
  value?: string;
  /** What is actually drawn when `value` is empty (tag colour or default); shown as the current colour. */
  fallback: string;
  onChange: (hex: string | undefined) => void;
  /** Label of the "no own colour" button, e.g. "come il tag". Omit if there is nothing to inherit. */
  resetLabel?: string;
  label?: string;
}

/**
 * Colour chooser with a fixed palette: 12 colours in 3 shades (rows: light, normal, dark).
 * Replaces the free colour picker, so every map uses the same few, matching colours.
 */
export default function ColorField({ value, fallback, onChange, resetLabel, label }: Props) {
  const box = useRef<HTMLDetailsElement>(null);
  const shown = value ?? fallback;
  // Colours outside the palette are either the built-in defaults or old custom values.
  const name = paletteName(shown) ?? (value ? `personalizzato ${shown}` : "predefinito");

  return (
    <details ref={box} className="color-field">
      <summary title="Cambia colore">
        <span className="color-dot" style={{ background: shown }} aria-hidden="true" />
        <span>{label ? `${label}: ` : ""}{name}{!value && resetLabel && resetLabel !== name ? ` (${resetLabel})` : ""}</span>
      </summary>
      <div className="palette" role="listbox" aria-label="Colori">
        {SHADES.map((shade, row) =>
          HUES.map((hue) => {
            const hex = hue.shades[row];
            const selected = shown.toLowerCase() === hex.toLowerCase();
            return (
              <button
                key={`${hue.id}-${shade.id}`}
                type="button"
                role="option"
                aria-selected={selected}
                className="swatch"
                style={{ background: hex }}
                title={`${hue.label} ${shade.label}`}
                aria-label={`${hue.label} ${shade.label}`}
                onClick={() => {
                  onChange(hex);
                  if (box.current) box.current.open = false;
                }}
              />
            );
          }),
        )}
      </div>
      <p className="palette-legend">righe: chiaro · normale · scuro</p>
      {resetLabel && (
        <button
          type="button"
          className="link-button"
          disabled={!value}
          onClick={() => {
            onChange(undefined);
            if (box.current) box.current.open = false;
          }}
        >
          {resetLabel}
        </button>
      )}
    </details>
  );
}
