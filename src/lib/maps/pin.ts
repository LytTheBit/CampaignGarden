import { DEFAULT_ICON, iconById } from "./icons";

/** White glyphs vanish on pale pins: use a dark glyph when the pin colour is light. */
function glyphColor(color: string): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return "#fff";
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.72 ? "#2b2620" : "#fff";
}

/**
 * SVG of a map pin (26x38) with the icon inside its head.
 * `color` must already be validated (it comes from lib/maps/build.ts or the editor's colour inputs).
 */
export function pinSvg(iconId: string, color: string): string {
  const glyph = glyphColor(color);
  const inner =
    iconId === DEFAULT_ICON
      ? `<circle cx="13" cy="13" r="5" fill="${glyph}"/>`
      : `<g transform="translate(5.8 5.8) scale(0.62)" fill="none" stroke="${glyph}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${iconById(iconId).svg}</g>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="38" viewBox="0 0 26 38">` +
    `<path d="M13 0C5.8 0 0 5.8 0 13c0 9.5 13 25 13 25s13-15.5 13-25C26 5.8 20.2 0 13 0z" fill="${color}" stroke="#fff" stroke-width="1.5"/>` +
    inner +
    `</svg>`
  );
}

/** Same colour check as the server uses, for values typed in the editor. */
export const isSafeColor = (v: unknown): v is string =>
  typeof v === "string" && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v.trim());
