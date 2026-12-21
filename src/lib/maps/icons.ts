// Icons for map points of interest: Tabler Icons (https://tabler.io/icons), MIT licence.
// 24x24 outline glyphs: only the inner shapes are kept; they are drawn with a stroke.
// Generated from @tabler/icons; to add one, copy its inner <path> elements here.

export interface MapIcon {
  id: string;
  label: string;
  /** Inner SVG markup (paths) of a 24x24 icon. */
  svg: string;
}

export const DEFAULT_ICON = "map-pin";

export const MAP_ICONS: MapIcon[] = [
  { id: "map-pin", label: "Luogo", svg: "<path d=\"M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\"/> <path d=\"M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0\"/>" },
  { id: "building-community", label: "Città", svg: "<path d=\"M8 9l5 5v7h-5v-4m0 4h-5v-7l5 -5m1 1v-6a1 1 0 0 1 1 -1h10a1 1 0 0 1 1 1v17h-8\"/> <path d=\"M13 7l0 .01\"/> <path d=\"M17 7l0 .01\"/> <path d=\"M17 11l0 .01\"/> <path d=\"M17 15l0 .01\"/>" },
  { id: "building-castle", label: "Castello", svg: "<path d=\"M15 19v-2a3 3 0 0 0 -6 0v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-14h4v3h3v-3h4v3h3v-3h4v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1\"/> <path d=\"M3 11l18 0\"/>" },
  { id: "building-fortress", label: "Fortezza", svg: "<path d=\"M7 21h1a1 1 0 0 0 1 -1v-1a3 3 0 0 1 6 0m3 2h1a1 1 0 0 0 1 -1v-15l-3 -2l-3 2v6h-4v-6l-3 -2l-3 2v15a1 1 0 0 0 1 1h2m8 -2v1a1 1 0 0 0 1 1h2\"/> <path d=\"M7 7v.01\"/> <path d=\"M7 10v.01\"/> <path d=\"M7 13v.01\"/> <path d=\"M17 7v.01\"/> <path d=\"M17 10v.01\"/> <path d=\"M17 13v.01\"/>" },
  { id: "tower", label: "Torre", svg: "<path d=\"M5 3h1a1 1 0 0 1 1 1v2h3v-2a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2h3v-2a1 1 0 0 1 1 -1h1a1 1 0 0 1 1 1v4.394a2 2 0 0 1 -.336 1.11l-1.328 1.992a2 2 0 0 0 -.336 1.11v7.394a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-7.394a2 2 0 0 0 -.336 -1.11l-1.328 -1.992a2 2 0 0 1 -.336 -1.11v-4.394a1 1 0 0 1 1 -1\"/> <path d=\"M10 21v-5a2 2 0 1 1 4 0v5\"/>" },
  { id: "home", label: "Villaggio", svg: "<path d=\"M5 12l-2 0l9 -9l9 9l-2 0\"/> <path d=\"M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7\"/> <path d=\"M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6\"/>" },
  { id: "building-church", label: "Tempio", svg: "<path d=\"M3 21l18 0\"/> <path d=\"M10 21v-4a2 2 0 0 1 4 0v4\"/> <path d=\"M10 5l4 0\"/> <path d=\"M12 3l0 5\"/> <path d=\"M6 21v-7m-2 2l8 -8l8 8m-2 -2v7\"/>" },
  { id: "crown", label: "Capitale", svg: "<path d=\"M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4l4 -6\"/>" },
  { id: "wall", label: "Mura", svg: "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M4 8h16\"/> <path d=\"M20 12h-16\"/> <path d=\"M4 16h16\"/> <path d=\"M9 4v4\"/> <path d=\"M14 8v4\"/> <path d=\"M8 12v4\"/> <path d=\"M16 12v4\"/> <path d=\"M11 16v4\"/>" },
  { id: "building-bank", label: "Mercato", svg: "<path d=\"M3 21l18 0\"/> <path d=\"M3 10l18 0\"/> <path d=\"M5 6l7 -3l7 3\"/> <path d=\"M4 10l0 11\"/> <path d=\"M20 10l0 11\"/> <path d=\"M8 14l0 3\"/> <path d=\"M12 14l0 3\"/> <path d=\"M16 14l0 3\"/>" },
  { id: "bed", label: "Locanda", svg: "<path d=\"M5 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M22 17v-3h-20\"/> <path d=\"M2 8v9\"/> <path d=\"M12 14h10v-2a3 3 0 0 0 -3 -3h-7v5\"/>" },
  { id: "beer", label: "Taverna", svg: "<path d=\"M9 21h6a1 1 0 0 0 1 -1v-3.625c0 -1.397 .29 -2.775 .845 -4.025l.31 -.7c.556 -1.25 .845 -2.253 .845 -3.65v-4a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1v4c0 1.397 .29 2.4 .845 3.65l.31 .7a9.931 9.931 0 0 1 .845 4.025v3.625a1 1 0 0 0 1 1\"/> <path d=\"M6 8h12\"/>" },
  { id: "building-bridge", label: "Ponte", svg: "<path d=\"M6 5l0 14\"/> <path d=\"M18 5l0 14\"/> <path d=\"M2 15l20 0\"/> <path d=\"M3 8a7.5 7.5 0 0 0 3 -2a6.5 6.5 0 0 0 12 0a7.5 7.5 0 0 0 3 2\"/> <path d=\"M12 10l0 5\"/>" },
  { id: "building-lighthouse", label: "Faro", svg: "<path d=\"M12 3l2 3l2 15h-8l2 -15l2 -3\"/> <path d=\"M8 9l8 0\"/> <path d=\"M3 11l2 -2l-2 -2\"/> <path d=\"M21 11l-2 -2l2 -2\"/>" },
  { id: "sailboat", label: "Porto", svg: "<path d=\"M2 20a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1\"/> <path d=\"M4 18l-1 -3h18l-1 3\"/> <path d=\"M11 12h7l-7 -9v9\"/> <path d=\"M8 7l-2 5\"/>" },
  { id: "anchor", label: "Molo", svg: "<path d=\"M12 9v12m-8 -8a8 8 0 0 0 16 0m1 0h-2m-14 0h-2\"/> <path d=\"M9 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/>" },
  { id: "ship", label: "Nave", svg: "<path d=\"M2 20a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1\"/> <path d=\"M4 18l-1 -5h18l-2 4\"/> <path d=\"M5 13v-6h8l4 6\"/> <path d=\"M7 7v-4h-1\"/>" },
  { id: "mountain", label: "Montagna", svg: "<path d=\"M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0l-6.921 14.612\"/> <path d=\"M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2\"/>" },
  { id: "trees", label: "Foresta", svg: "<path d=\"M16 5l3 3l-2 1l4 4l-3 1l4 4h-9\"/> <path d=\"M15 21l0 -3\"/> <path d=\"M8 13l-2 -2\"/> <path d=\"M8 12l2 -2\"/> <path d=\"M8 21v-13\"/> <path d=\"M5.824 16a3 3 0 0 1 -2.743 -3.69a3 3 0 0 1 .304 -4.833a3 3 0 0 1 4.615 -3.707a3 3 0 0 1 4.614 3.707a3 3 0 0 1 .305 4.833a3 3 0 0 1 -2.919 3.695h-4l-.176 -.005\"/>" },
  { id: "cactus", label: "Deserto", svg: "<path d=\"M6 9v1a3 3 0 0 0 3 3h1\"/> <path d=\"M18 8v5a3 3 0 0 1 -3 3h-1\"/> <path d=\"M10 21v-16a2 2 0 1 1 4 0v16\"/> <path d=\"M7 21h10\"/>" },
  { id: "droplet", label: "Acqua", svg: "<path d=\"M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546\"/>" },
  { id: "fish", label: "Pesca", svg: "<path d=\"M16.69 7.44a6.973 6.973 0 0 0 -1.69 4.56c0 1.747 .64 3.345 1.699 4.571\"/> <path d=\"M2 9.504c7.715 8.647 14.75 10.265 20 2.498c-5.25 -7.761 -12.285 -6.142 -20 2.504\"/> <path d=\"M18 11v.01\"/> <path d=\"M11.5 10.5c-.667 1 -.667 2 0 3\"/>" },
  { id: "flame", label: "Fuoco", svg: "<path d=\"M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235\"/>" },
  { id: "campfire", label: "Accampamento", svg: "<path d=\"M4 21l16 -4\"/> <path d=\"M20 21l-16 -4\"/> <path d=\"M12 15a4 4 0 0 0 4 -4c0 -3 -2 -3 -2 -8c-4 2 -6 5 -6 8a4 4 0 0 0 4 4\"/>" },
  { id: "tent", label: "Tenda", svg: "<path d=\"M11 14l4 6h6l-9 -16l-9 16h6l4 -6\"/>" },
  { id: "pyramid", label: "Piramide", svg: "<path d=\"M11.105 21.788a1.994 1.994 0 0 0 1.789 0l8.092 -4.054c.538 -.27 .718 -.951 .385 -1.452l-8.54 -13.836a.999 .999 0 0 0 -1.664 0l-8.54 13.836a1.005 1.005 0 0 0 .386 1.452l8.092 4.054\"/> <path d=\"M12 2v20\"/>" },
  { id: "door", label: "Ingresso", svg: "<path d=\"M14 12v.01\"/> <path d=\"M3 21h18\"/> <path d=\"M6 21v-16a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v16\"/>" },
  { id: "skull", label: "Pericolo", svg: "<path d=\"M12 4c4.418 0 8 3.358 8 7.5c0 1.901 -.755 3.637 -2 4.96l0 2.54a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-2.54c-1.245 -1.322 -2 -3.058 -2 -4.96c0 -4.142 3.582 -7.5 8 -7.5\"/> <path d=\"M10 17v3\"/> <path d=\"M14 17v3\"/> <path d=\"M8 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M14 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/>" },
  { id: "ghost", label: "Infestato", svg: "<path d=\"M5 11a7 7 0 0 1 14 0v7a1.78 1.78 0 0 1 -3.1 1.4a1.65 1.65 0 0 0 -2.6 0a1.65 1.65 0 0 1 -2.6 0a1.65 1.65 0 0 0 -2.6 0a1.78 1.78 0 0 1 -3.1 -1.4v-7\"/> <path d=\"M10 10l.01 0\"/> <path d=\"M14 10l.01 0\"/> <path d=\"M10 14a3.5 3.5 0 0 0 4 0\"/>" },
  { id: "swords", label: "Battaglia", svg: "<path d=\"M21 3v5l-11 9l-4 4l-3 -3l4 -4l9 -11l5 0\"/> <path d=\"M5 13l6 6\"/> <path d=\"M14.32 17.32l3.68 3.68l3 -3l-3.365 -3.365\"/> <path d=\"M10 5.5l-2 -2.5h-5v5l3 2.5\"/>" },
  { id: "shield", label: "Difesa", svg: "<path d=\"M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3\"/>" },
  { id: "book", label: "Biblioteca", svg: "<path d=\"M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0\"/> <path d=\"M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0\"/> <path d=\"M3 6l0 13\"/> <path d=\"M12 6l0 13\"/> <path d=\"M21 6l0 13\"/>" },
  { id: "key", label: "Chiave", svg: "<path d=\"M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0\"/> <path d=\"M15 9h.01\"/>" },
  { id: "diamond", label: "Tesoro", svg: "<path d=\"M6 5h12l3 5l-8.5 9.5a.7 .7 0 0 1 -1 0l-8.5 -9.5l3 -5\"/> <path d=\"M10 12l-2 -2.2l.6 -1\"/>" },
  { id: "coin", label: "Commercio", svg: "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M14.8 9a2 2 0 0 0 -1.8 -1h-2a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4h-2a2 2 0 0 1 -1.8 -1\"/> <path d=\"M12 7v10\"/>" },
  { id: "star", label: "Importante", svg: "<path d=\"M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245\"/>" },
  { id: "flag", label: "Bandiera", svg: "<path d=\"M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0v-9\"/> <path d=\"M5 21v-7\"/>" },
  { id: "compass", label: "Esplorazione", svg: "<path d=\"M8 16l2 -6l6 -2l-2 6l-6 2\"/> <path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M12 3l0 2\"/> <path d=\"M12 19l0 2\"/> <path d=\"M3 12l2 0\"/> <path d=\"M19 12l2 0\"/>" },
  { id: "eye", label: "Osservatorio", svg: "<path d=\"M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6\"/>" },
  { id: "alert-triangle", label: "Attenzione", svg: "<path d=\"M12 9v4\"/> <path d=\"M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0\"/> <path d=\"M12 16h.01\"/>" },
  { id: "question-mark", label: "Mistero", svg: "<path d=\"M8 8a3.5 3 0 0 1 3.5 -3h1a3.5 3 0 0 1 3.5 3a3 3 0 0 1 -2 3a3 4 0 0 0 -2 4\"/> <path d=\"M12 19l0 .01\"/>" },
  { id: "moon", label: "Luna", svg: "<path d=\"M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008\"/>" },
  { id: "sun", label: "Sole", svg: "<path d=\"M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\"/> <path d=\"M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7\"/>" },
];

const BY_ID = new Map(MAP_ICONS.map((i) => [i.id, i]));

export const isIconId = (id: unknown): id is string => typeof id === "string" && BY_ID.has(id);
export const iconById = (id: string): MapIcon => BY_ID.get(id) ?? (BY_ID.get(DEFAULT_ICON) as MapIcon);
