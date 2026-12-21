"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { pinSvg } from "@/lib/maps/pin";
import type { MapConfig, MapItemBase } from "@/lib/maps/types";

/** Popup content built from DOM nodes with textContent: names and notes can never inject HTML. */
function popup(item: MapItemBase): HTMLElement {
  const box = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = item.name;
  box.append(title);
  const tag = document.createElement("div");
  tag.className = "map-popup-tag";
  tag.textContent = item.tag;
  box.append(tag);
  if (item.note) {
    const note = document.createElement("div");
    note.className = "map-popup-note";
    note.textContent = item.note;
    box.append(note);
  }
  if (item.url) {
    const link = document.createElement("a");
    link.href = item.url;
    link.textContent = "apri la pagina →";
    box.append(link);
  }
  return box;
}

/** Area-weighted centre of a polygon (falls back to the bounding box for degenerate shapes). */
function centroid(points: { x: number; y: number }[]): { x: number; y: number } {
  let area = 0, cx = 0, cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const f = a.x * b.y - b.x * a.y;
    area += f;
    cx += (a.x + b.x) * f;
    cy += (a.y + b.y) * f;
  }
  if (Math.abs(area) < 1e-6) {
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

interface Ctx {
  map: Leaflet.Map;
  bases: Leaflet.ImageOverlay[];
  groups: Map<string, Leaflet.LayerGroup>;
  labels: Leaflet.Marker[];
}

const key = (kind: "m" | "r", tag: string) => `${kind}:${tag}`;

export default function MapView({ config }: { config: MapConfig }) {
  const host = useRef<HTMLDivElement>(null);
  const ctx = useRef<Ctx | null>(null);
  const [ready, setReady] = useState(false);

  const baseIndexes = config.layers.map((_, i) => i);
  const [base, setBase] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [labels, setLabels] = useState(true);

  // Build the map once per config.
  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;

    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !host.current) return;

      const { width, height, zoomOut } = config;
      const at = (x: number, y: number): [number, number] => [height - y, x]; // image pixels -> Leaflet
      const bounds: [[number, number], [number, number]] = [[0, 0], [height, width]];

      // minZoom starts far below 0: with CRS.Simple one image pixel is zoom 0, so a big map must
      // zoom out below it to fit the screen (Leaflet would otherwise clamp to 0). Narrowed below.
      const map = L.map(host.current, { crs: L.CRS.Simple, attributionControl: false, scrollWheelZoom: false, minZoom: -10, zoomSnap: 0.1 });
      // Own panes keep the images under the polygons whatever order layers are switched in.
      map.createPane("baseImages").style.zIndex = "200";

      const bases: Leaflet.ImageOverlay[] = [];
      config.layers.forEach((layer, i) => {
        bases[i] = L.imageOverlay(layer.url, bounds, { pane: "baseImages" });
      });

      map.fitBounds(bounds);
      const fit = map.getBoundsZoom(bounds);
      map.setMinZoom(fit - zoomOut);
      map.setMaxZoom(fit + 5);
      const pad = Math.max(width, height) * (0.15 + 0.5 * zoomOut);
      map.setMaxBounds([[-pad, -pad], [height + pad, width + pad]]);

      // The wheel only zooms the map after you click it, so scrolling the page never gets stuck.
      map.on("click focus", () => map.scrollWheelZoom.enable());
      map.on("mouseout blur", () => map.scrollWheelZoom.disable());

      const groups = new Map<string, Leaflet.LayerGroup>();
      const group = (k: string) => {
        let g = groups.get(k);
        if (!g) groups.set(k, (g = L.layerGroup()));
        return g;
      };
      const labelMarkers: Leaflet.Marker[] = [];

      for (const r of config.regions) {
        const g = group(key("r", r.tag));
        const polygon = L.polygon(
          r.points.map((p) => at(p.x, p.y)),
          { color: r.color, weight: 2, fillColor: r.fillColor ?? r.color, fillOpacity: 0.15 },
        ).bindPopup(popup(r));
        polygon.on("mouseover", () => polygon.setStyle({ fillOpacity: 0.35 }));
        polygon.on("mouseout", () => polygon.setStyle({ fillOpacity: 0.15 }));
        g.addLayer(polygon);

        const c = centroid(r.points);
        const text = document.createElement("span");
        text.textContent = r.name;
        const label = L.marker(at(c.x, c.y), {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ html: text, className: "region-label", iconSize: [0, 0] }),
        });
        labelMarkers.push(label);
        g.addLayer(label);
      }
      for (const m of config.markers) {
        const icon = L.divIcon({ html: pinSvg(m.icon, m.color), className: "map-pin", iconSize: [26, 38], iconAnchor: [13, 38], popupAnchor: [0, -34] });
        group(key("m", m.tag)).addLayer(L.marker(at(m.x, m.y), { icon, title: m.name, alt: m.name }).bindPopup(popup(m)));
      }
      groups.forEach((g) => g.addTo(map));

      ctx.current = { map, bases, groups, labels: labelMarkers };
      setReady(true);
      dispose = () => {
        map.remove();
        ctx.current = null;
      };
    })();

    return () => {
      cancelled = true;
      setReady(false);
      dispose?.();
    };
  }, [config]);

  // Base map (one at a time).
  useEffect(() => {
    const c = ctx.current;
    if (!ready || !c) return;
    c.bases.forEach((image, i) => {
      if (!image) return;
      if (i === base) image.addTo(c.map);
      else image.remove();
    });
  }, [ready, base]);

  // Show / hide tags.
  useEffect(() => {
    const c = ctx.current;
    if (!ready || !c) return;
    c.groups.forEach((g, k) => (hidden.has(k) ? c.map.removeLayer(g) : g.addTo(c.map)));
  }, [ready, hidden]);

  // Region names.
  useEffect(() => {
    const c = ctx.current;
    if (!ready || !c) return;
    c.labels.forEach((m) => m.setOpacity(labels ? 1 : 0));
  }, [ready, labels]);

  const toggle = (set: Set<string>, k: string) => {
    const next = new Set(set);
    if (!next.delete(k)) next.add(k);
    return next;
  };
  const setGroup = (kind: "m" | "r", tags: string[], show: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      tags.forEach((t) => (show ? next.delete(key(kind, t)) : next.add(key(kind, t))));
      return next;
    });

  const chips = (kind: "m" | "r", title: string, tags: string[]) =>
    tags.length === 0 ? null : (
      <div className="map-group" role="group" aria-label={title}>
        <span className="map-group-label">{title}</span>
        {tags.map((t) => (
          <button key={t} type="button" className="map-chip" aria-pressed={!hidden.has(key(kind, t))} onClick={() => setHidden((p) => toggle(p, key(kind, t)))}>
            {t}
          </button>
        ))}
        {tags.length > 1 && (
          <>
            <button type="button" className="map-mini" onClick={() => setGroup(kind, tags, true)}>tutti</button>
            <button type="button" className="map-mini" onClick={() => setGroup(kind, tags, false)}>nessuno</button>
          </>
        )}
      </div>
    );

  return (
    <div className="map-embed">
      <div className="map-toolbar">
        {baseIndexes.length > 1 && (
          <div className="map-group" role="radiogroup" aria-label="Mappa">
            <span className="map-group-label">Mappa</span>
            {baseIndexes.map((i) => (
              <button key={i} type="button" role="radio" aria-checked={base === i} className="map-chip" aria-pressed={base === i} onClick={() => setBase(i)}>
                {config.layers[i].label}
              </button>
            ))}
          </div>
        )}
        {chips("m", "Luoghi", config.markerTags)}
        {chips("r", "Regioni", config.regionTags)}
        {config.regions.length > 0 && (
          <div className="map-group">
            <button type="button" className="map-chip" aria-pressed={labels} onClick={() => setLabels((v) => !v)}>
              Nomi delle regioni
            </button>
          </div>
        )}
      </div>
      <div ref={host} className="map-canvas" role="region" aria-label="Mappa interattiva" />
    </div>
  );
}
