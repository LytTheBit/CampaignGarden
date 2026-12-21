import { readImageSize } from "./imageSize";
import { lookupImage } from "@/lib/content/images";
import { canSee } from "@/lib/auth/roles";
import { encodeMarkdownPath } from "@/lib/content/slug";
import type { Note } from "@/lib/content/types";
import type { Vault } from "@/lib/content/vault";
import { DEFAULT_ICON, isIconId } from "./icons";
import { DEFAULT_MARKER_TAG, DEFAULT_REGION_TAG, type MapConfig, type MapLayer, type MapMarker, type MapRegion } from "./types";

export type MapResult = { ok: true; config: MapConfig } | { ok: false; error: string };

const MAX = { layers: 12, markers: 800, regions: 300, points: 500, tags: 40 };
const DEFAULT_MARKER = "#c9302c";
const DEFAULT_REGION = "#a8854f";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
/** Only plain colour values are passed to the browser (the colour ends up in SVG and CSS). */
const color = (v: unknown, fallback: string): string =>
  typeof v === "string" && /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(v.trim()) ? v.trim() : fallback;

const norm = (s: string) => s.normalize("NFC").trim().replace(/\.md$/i, "").replace(/\s+/g, " ").toLowerCase();

/**
 * A map item's "link" may be a [[wikilink]], a site path, an old Digital Garden permalink
 * ("/Mondo/Harret/Luoghi/Castel Wissen/") or an https URL. Only pages the viewer can see resolve.
 */
export function resolveMapLink(raw: unknown, vault: Vault): string | undefined {
  const s = text(raw, 400);
  if (!s) return undefined;

  const wiki = /^\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]$/.exec(s);
  if (wiki) {
    const note = vault.resolve(wiki[1]);
    return note ? (note.isHome ? "/" : note.url) : undefined;
  }
  if (/^https:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return undefined; // javascript:, data:, http: ...

  let path = s;
  try {
    path = decodeURIComponent(s);
  } catch {
    /* keep as is */
  }
  const key = norm(path.replace(/^\/+|\/+$/g, ""));
  const note = vault.notes.find(
    (n) =>
      norm(n.path) === key ||
      n.slug === key ||
      norm(String(n.frontmatter.permalink ?? "").replace(/^\/+|\/+$/g, "")) === key,
  );
  return note ? (note.isHome ? "/" : note.url) : undefined;
}

/** A layer image: a file name known to the vault ("image") or an /img/ path ("url"). */
function resolveLayerUrl(layer: Record<string, unknown>, vault: Vault): string | undefined {
  const image = text(layer.image, 300);
  if (image) {
    const hit = lookupImage(vault.images, image);
    if (hit) return encodeMarkdownPath(hit);
  }
  const url = text(layer.url, 500);
  if (url && url.startsWith("/img/") && !url.includes("..")) {
    let decoded = url;
    try {
      decoded = decodeURIComponent(url);
    } catch {
      /* keep as is */
    }
    return encodeMarkdownPath(decoded);
  }
  return undefined;
}

interface Defaults {
  width?: unknown;
  height?: unknown;
  zoomOut?: unknown;
}

/** Validates the JSON of a ```mappa block and resolves links/images for this viewer. */
export function buildMapConfig(raw: unknown, ctx: { vault: Vault; note: Note; defaults?: Defaults }): MapResult {
  if (!isObj(raw)) return { ok: false, error: "i dati della mappa non sono un oggetto JSON" };
  const { vault } = ctx;

  const zoomOut = Math.min(4, Math.max(0, num(raw.zoomOut ?? ctx.defaults?.zoomOut) ?? 0));

  const layers: MapLayer[] = (Array.isArray(raw.layers) ? raw.layers : [])
    .slice(0, MAX.layers)
    .flatMap((l) => {
      if (!isObj(l)) return [];
      const url = resolveLayerUrl(l, vault);
      if (!url) return [];
      // Old "overlay" layers are no longer supported: they are skipped.
      if (l.overlay === true) return [];
      return [{ label: text(l.label, 40) ?? "Mappa", url }];
    });
  if (layers.length === 0) {
    return { ok: false, error: "serve almeno una mappa in «layers» (usa «image» con il nome del file)" };
  }

  // The size of the map is the size of its first picture; "width" and "height" are only needed
  // to override it (they are no longer written in the notes).
  const size = layers[0] ? readImageSize(layers[0].url) : undefined;
  const width = num(raw.width ?? ctx.defaults?.width) ?? size?.width;
  const height = num(raw.height ?? ctx.defaults?.height) ?? size?.height;
  if (!width || !height || width < 100 || height < 100 || width > 30000 || height > 30000) {
    return { ok: false, error: "non riesco a leggere le dimensioni dell'immagine: scrivi «width» e «height» nel blocco della mappa" };
  }

  // Optional defaults per tag: { "Città": { "icon": "building-community", "color": "#8b5a2b" } }
  const tagStyles = new Map<string, { icon?: string; color?: string; fillColor?: string }>();
  if (isObj(raw.tags)) {
    for (const [name, style] of Object.entries(raw.tags).slice(0, MAX.tags)) {
      if (!isObj(style) || !name.trim()) continue;
      tagStyles.set(name.trim().slice(0, 40), {
        icon: isIconId(style.icon) ? style.icon : undefined,
        color: style.color ? color(style.color, "") || undefined : undefined,
        fillColor: style.fillColor ? color(style.fillColor, "") || undefined : undefined,
      });
    }
  }

  const visible = (item: Record<string, unknown>) =>
    item.visibility === "dm" || item.visibility === "players" || item.visibility === "public"
      ? canSee(vault.role, item.visibility)
      : true;

  const markers: MapMarker[] = [];
  for (const m of (Array.isArray(raw.markers) ? raw.markers : []).slice(0, MAX.markers)) {
    if (!isObj(m) || !visible(m)) continue;
    const x = num(m.x), y = num(m.y), name = text(m.name, 80);
    if (x === undefined || y === undefined || !name) continue;
    const tag = text(m.tag, 40) ?? DEFAULT_MARKER_TAG;
    const style = tagStyles.get(tag);
    markers.push({
      name, x, y, tag,
      icon: isIconId(m.icon) ? m.icon : (style?.icon ?? DEFAULT_ICON),
      color: color(m.color, style?.color ?? DEFAULT_MARKER),
      url: resolveMapLink(m.link, vault),
      note: text(m.note, 300),
    });
  }

  const regions: MapRegion[] = [];
  for (const r of (Array.isArray(raw.regions) ? raw.regions : []).slice(0, MAX.regions)) {
    if (!isObj(r) || !visible(r)) continue;
    const name = text(r.name, 80);
    const points = (Array.isArray(r.points) ? r.points : [])
      .slice(0, MAX.points)
      .flatMap((p) => (isObj(p) && num(p.x) !== undefined && num(p.y) !== undefined ? [{ x: num(p.x)!, y: num(p.y)! }] : []));
    if (!name || points.length < 3) continue;
    const tag = text(r.tag, 40) ?? DEFAULT_REGION_TAG;
    const style = tagStyles.get(tag);
    const fill = r.fillColor ? color(r.fillColor, "") : "";
    regions.push({
      name, points, tag,
      color: color(r.color, style?.color ?? DEFAULT_REGION),
      fillColor: fill || style?.fillColor,
      url: resolveMapLink(r.link, vault),
      note: text(r.note, 300),
    });
  }

  // Tags in the order the author listed them, then by first appearance.
  const order = (used: string[]) => {
    const listed = [...tagStyles.keys()].filter((t) => used.includes(t));
    return [...listed, ...used.filter((t) => !listed.includes(t))];
  };
  const unique = (xs: string[]) => [...new Set(xs)];
  const markerTags = order(unique(markers.map((m) => m.tag)));
  const regionTags = order(unique(regions.map((r) => r.tag)));

  return { ok: true, config: { width, height, zoomOut, layers, markers, regions, markerTags, regionTags } };
}

/**
 * Notes written for the old Digital Garden site embed the map as raw HTML
 * (<div id="map-canvas"> + <script id="map-data"> with the size in the frontmatter).
 * Raw HTML is never rendered here, so it is turned into a ```mappa block first.
 */
export function convertLegacyMap(body: string, note: Note): string {
  if (!/id=["']map-data["']/.test(body)) return body;
  let out = body
    .replace(/<div[^>]*id=["']map-canvas["'][^>]*>\s*<\/div>/gi, "")
    .replace(/<link[^>]*leaflet[^>]*>/gi, "")
    .replace(/<script[^>]*src=[^>]*leaflet[^>]*>\s*<\/script>/gi, "");

  out = out.replace(/<script[^>]*id=["']map-data["'][^>]*>([\s\S]*?)<\/script>/i, (_all, json: string) => {
    try {
      const data = JSON.parse(json);
      const fm = note.frontmatter;
      const merged = {
        width: fm.mapWidth,
        height: fm.mapHeight,
        zoomOut: fm.mapZoomOut,
        ...data,
      };
      return "```mappa\n" + JSON.stringify(merged) + "\n```";
    } catch {
      return "*(mappa: i dati JSON non sono validi)*";
    }
  });
  return out;
}
