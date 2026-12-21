/** Ready-made colours for map pins, borders and fills: 12 hues x 3 shades (light / normal / dark). */

export type Shade = "light" | "normal" | "dark";
export const SHADES: { id: Shade; label: string }[] = [
  { id: "light", label: "chiaro" },
  { id: "normal", label: "normale" },
  { id: "dark", label: "scuro" },
];

export interface Hue {
  id: string;
  label: string;
  /** Hex values in the order of SHADES. */
  shades: [string, string, string];
}

export const HUES: Hue[] = [
  { id: "giallo", label: "Giallo", shades: ["#f7e27a", "#f1c40f", "#b08a00"] },
  { id: "blu", label: "Blu", shades: ["#7fb3f0", "#2f6fd0", "#1a3f8a"] },
  { id: "rosso", label: "Rosso", shades: ["#f08a85", "#d83a34", "#8f1d1a"] },
  { id: "arancione", label: "Arancione", shades: ["#f8b878", "#ef7d1a", "#a54a05"] },
  { id: "verde", label: "Verde", shades: ["#8fd68f", "#3aa14a", "#1f6b2e"] },
  { id: "viola", label: "Viola", shades: ["#c39be0", "#8e4fc0", "#55277f"] },
  { id: "bianco", label: "Bianco", shades: ["#ffffff", "#f1ede0", "#cfc8b0"] },
  { id: "grigio", label: "Grigio", shades: ["#c4c7c9", "#8a8f93", "#4f5458"] },
  { id: "nero", label: "Nero", shades: ["#4a4a4a", "#222222", "#000000"] },
  { id: "marrone", label: "Marrone", shades: ["#c49a6c", "#8b5a2b", "#4e2f14"] },
  { id: "rosa", label: "Rosa", shades: ["#f7b3d0", "#ec6fa4", "#b83a74"] },
  { id: "turchese", label: "Turchese", shades: ["#7fe0d8", "#1fb5a8", "#0d7770"] },
];

const BY_HEX = new Map<string, string>();
for (const hue of HUES) {
  hue.shades.forEach((hex, i) => BY_HEX.set(hex.toLowerCase(), `${hue.label} ${SHADES[i].label}`));
}

/** "Rosso scuro" for a palette colour, undefined for anything else (e.g. an old custom colour). */
export const paletteName = (hex: string | undefined): string | undefined => (hex ? BY_HEX.get(hex.toLowerCase()) : undefined);
