"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GraphData } from "@/lib/graph/build";

/**
 * Interactive link graph, like Obsidian's graph view.
 *  - computer: hover shows a page and its neighbours, click opens it, drag moves it, wheel zooms
 *  - phone: tap selects a page (a card appears with "Apri"), drag pans, two fingers zoom
 * No library: a small force simulation drawn on a <canvas>.
 */

// One colour per top-level folder; light and dark sets, picked from the site theme.
const PALETTE_LIGHT = ["#1d6256", "#7a2230", "#8f6f22", "#3d5a99", "#6a4a8a", "#b0541f", "#4d7a2a", "#8a3d6a", "#2f7f93", "#6b6b4a"];
const PALETTE_DARK = ["#6dc2ae", "#d4646f", "#d4aa4e", "#7fa2e8", "#b393d6", "#f0925a", "#9ad06a", "#d98ab8", "#6fc7e8", "#b9b894"];

interface Sim {
  id: string;
  index: number; // index in data.nodes
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  pinned: boolean;
}

type Depth = 0 | 1 | 2;

/** Inline SVG of the toolbar icons, prepared by the server page (the icon set is server-side only). */
export type GraphIcons = Record<string, string>;

// Tuning of the force layout (tested on the real graph: ~200 pages spread without overlapping).
const REPULSE = 5000; // how strongly pages push each other away
const REST = 80; // preferred length of a link
const SPRING = 0.02; // how strongly a link pulls
const GRAVITY = 0.04; // pull towards the centre, keeps stray pages from drifting off
const DAMPING = 0.62; // lower = calmer movement
const MAX_SPEED = 10;
const COOL = 0.992; // per frame: slower = longer, smoother settling
const REHEAT = 0.25; // how much a filter change or a drag stirs the layout (1 = full restart)

export default function GraphView({ data, focusId, icons }: { data: GraphData; focusId: string | null; icons: GraphIcons }) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [query, setQuery] = useState("");
  const [labels, setLabels] = useState(true);
  const [orphans, setOrphans] = useState(false);
  const [depth, setDepth] = useState<Depth>(focusId ? 1 : 0);
  const [hiddenGroups, setHiddenGroups] = useState<Set<string>>(new Set());
  const [panelOpen, setPanelOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  // Live drawing state lives in refs: it changes every frame and must not re-render React.
  const sims = useRef<Sim[]>([]);
  const edgesRef = useRef<[number, number][]>([]);
  const view = useRef({ x: 0, y: 0, k: 1 });
  const viewGoal = useRef<{ x: number; y: number; k: number } | null>(null); // the view glides here
  const hover = useRef<string | null>(null);
  const alpha = useRef(1);
  const raf = useRef(0);
  const dirty = useRef(true);
  const size = useRef({ w: 600, h: 500, dpr: 1 });
  const opts = useRef({ labels, query: "", selected: null as string | null, focusId });
  opts.current = { labels, query: query.trim().toLowerCase(), selected, focusId };

  const groupColor = useMemo(() => {
    const m = new Map<string, number>();
    data.groups.forEach((g, i) => m.set(g, i % PALETTE_LIGHT.length));
    return m;
  }, [data.groups]);

  const neighbours = useMemo(() => {
    const adj: number[][] = data.nodes.map(() => []);
    data.edges.forEach(([a, b]) => {
      adj[a].push(b);
      adj[b].push(a);
    });
    return adj;
  }, [data]);
  const indexById = useMemo(() => new Map(data.nodes.map((n, i) => [n.id, i])), [data.nodes]);

  /** Which nodes are shown: filters + (optionally) only the surroundings of the focused page. */
  const visible = useMemo(() => {
    let allowed: Set<number> | null = null;
    const start = focusId ? indexById.get(focusId) : undefined;
    if (depth > 0 && start !== undefined) {
      allowed = new Set([start]);
      let frontier = [start];
      for (let d = 0; d < depth; d++) {
        const next: number[] = [];
        for (const i of frontier) for (const j of neighbours[i]) if (!allowed.has(j)) (allowed.add(j), next.push(j));
        frontier = next;
      }
    }
    const out: number[] = [];
    data.nodes.forEach((n, i) => {
      if (allowed && !allowed.has(i)) return;
      if (hiddenGroups.has(n.group)) return;
      if (!orphans && n.degree === 0 && i !== start) return;
      out.push(i);
    });
    return out;
  }, [data.nodes, neighbours, indexById, focusId, depth, hiddenGroups, orphans]);

  const radius = (degree: number) => 3.5 + Math.sqrt(degree) * 1.7;

  // ---- (re)build the simulation when the set of visible nodes changes --------------------------
  const firstBuild = useRef(true);
  useEffect(() => {
    const old = new Map(sims.current.map((x) => [x.id, x]));
    const shown = new Set(visible);
    const placed = new Map<number, Sim>();
    old.forEach((x) => shown.has(x.index) && placed.set(x.index, x));
    sims.current = visible.map((i, k) => {
      const n = data.nodes[i];
      const prev = old.get(n.id);
      if (prev) return { ...prev, index: i, r: radius(n.degree) };
      // a page that appears (a folder was switched on) starts beside a page it is linked to,
      // so it does not fly in from the middle of the screen
      const anchors = neighbours[i].map((j) => placed.get(j)).filter(Boolean) as Sim[];
      let x: number, y: number;
      if (anchors.length) {
        x = anchors.reduce((t, q) => t + q.x, 0) / anchors.length + (Math.random() - 0.5) * 50;
        y = anchors.reduce((t, q) => t + q.y, 0) / anchors.length + (Math.random() - 0.5) * 50;
      } else {
        const ang = (k / Math.max(1, visible.length)) * Math.PI * 2;
        const spread = 60 + Math.sqrt(visible.length) * 22;
        x = Math.cos(ang) * spread;
        y = Math.sin(ang) * spread;
      }
      const s2: Sim = { id: n.id, index: i, x, y, vx: 0, vy: 0, r: radius(n.degree), pinned: false };
      placed.set(i, s2);
      return s2;
    });
    edgesRef.current = data.edges.filter(([a2, b2]) => shown.has(a2) && shown.has(b2));
    if (firstBuild.current) {
      // the first picture is computed in advance, so the page opens already settled
      firstBuild.current = false;
      alpha.current = 1;
      for (let i = 0; i < 90; i++) step(0.5);
      fit(false);
    } else {
      alpha.current = Math.max(alpha.current, REHEAT);
      fit(true);
    }
    dirty.current = true;
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, data]);

  /** One step of the simulation: repulsion, springs on links, gentle pull to the centre. */
  function step(strength = 1) {
    const list = sims.current;
    const n = list.length;
    if (n === 0) return;
    const pos = new Map<number, Sim>();
    list.forEach((x) => pos.set(x.index, x));
    const a = alpha.current * strength;

    for (let i = 0; i < n; i++) {
      const p = list[i];
      for (let j = i + 1; j < n; j++) {
        const q = list[j];
        let dx = p.x - q.x;
        let dy = p.y - q.y;
        let d2 = dx * dx + dy * dy;
        if (d2 > 640000) continue; // too far apart to matter
        if (d2 < 1) (dx = Math.random() - 0.5, dy = Math.random() - 0.5, d2 = 1);
        const d = Math.sqrt(d2);
        // bigger pages keep a bigger distance
        const f = ((REPULSE * a) / (d2 + 60)) * (1 + (p.r + q.r) / 14);
        p.vx += (dx / d) * f;
        p.vy += (dy / d) * f;
        q.vx -= (dx / d) * f;
        q.vy -= (dy / d) * f;
      }
    }
    for (const [ai, bi] of edgesRef.current) {
      const p = pos.get(ai);
      const q = pos.get(bi);
      if (!p || !q) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - (REST + p.r + q.r)) * SPRING * a;
      p.vx += (dx / d) * f;
      p.vy += (dy / d) * f;
      q.vx -= (dx / d) * f;
      q.vy -= (dy / d) * f;
    }
    for (const p of list) {
      p.vx -= p.x * GRAVITY * a;
      p.vy -= p.y * GRAVITY * a;
      p.vx *= DAMPING;
      p.vy *= DAMPING;
      const v = Math.hypot(p.vx, p.vy);
      if (v > MAX_SPEED) (p.vx *= MAX_SPEED / v, p.vy *= MAX_SPEED / v);
      if (!p.pinned) {
        p.x += p.vx;
        p.y += p.vy;
      }
    }
  }

  /** Zoom and move the view so that the pages fit (the 2% farthest out may stay outside). */
  function fit(glide = false) {
    const list = sims.current;
    const { w, h } = size.current;
    if (list.length === 0) return;
    const xs = list.map((x) => x.x).sort((p, q) => p - q);
    const ys = list.map((x) => x.y).sort((p, q) => p - q);
    const at = (arr: number[], f: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(f * (arr.length - 1))))];
    const [x0, x1, y0, y1] = list.length > 20 ? [at(xs, 0.02), at(xs, 0.98), at(ys, 0.02), at(ys, 0.98)] : [xs[0], xs[xs.length - 1], ys[0], ys[ys.length - 1]];
    const pad = 60;
    const k = Math.min(2, Math.max(0.15, Math.min((w - pad * 2) / Math.max(60, x1 - x0), (h - pad * 2) / Math.max(60, y1 - y0))));
    const goal = { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
    if (glide) viewGoal.current = goal;
    else (view.current = goal, (viewGoal.current = null));
    dirty.current = true;
  }

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { w, h, dpr } = size.current;
    const v = view.current;
    const style = getComputedStyle(document.documentElement);
    const ink = style.getPropertyValue("--ink").trim() || "#222";
    const muted = style.getPropertyValue("--muted").trim() || "#777";
    const brass = style.getPropertyValue("--brass").trim() || "#a80";
    const bg = style.getPropertyValue("--panel").trim() || "#eee";
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    const palette = dark ? PALETTE_DARK : PALETTE_LIGHT;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const { query: q, selected: sel, focusId: foc } = opts.current;
    const active = hover.current ?? sel;
    const activeIdx = active ? indexById.get(active) : undefined;
    const near = new Set<number>();
    if (activeIdx !== undefined) {
      near.add(activeIdx);
      neighbours[activeIdx].forEach((j) => near.add(j));
    }
    const matches = new Set<number>();
    if (q) data.nodes.forEach((n, i) => n.title.toLowerCase().includes(q) && matches.add(i));
    const dim = activeIdx !== undefined || q ? 0.12 : 1;

    const pos = new Map<number, Sim>();
    sims.current.forEach((s) => pos.set(s.index, s));
    const sx = (x: number) => x * v.k + v.x;
    const sy = (y: number) => y * v.k + v.y;

    // links
    ctx.lineWidth = 1;
    for (const [a, b] of edgesRef.current) {
      const p = pos.get(a);
      const q2 = pos.get(b);
      if (!p || !q2) continue;
      const lit = activeIdx !== undefined && (a === activeIdx || b === activeIdx);
      ctx.globalAlpha = activeIdx !== undefined ? (lit ? 0.85 : 0.06) : q ? 0.08 : 0.28;
      ctx.strokeStyle = lit ? brass : muted;
      ctx.beginPath();
      ctx.moveTo(sx(p.x), sy(p.y));
      ctx.lineTo(sx(q2.x), sy(q2.y));
      ctx.stroke();
    }

    // nodes
    for (const s of sims.current) {
      const node = data.nodes[s.index];
      const isNear = activeIdx === undefined || near.has(s.index);
      const isMatch = !q || matches.has(s.index);
      const faded = !(isNear && isMatch);
      ctx.globalAlpha = faded ? dim : 1;
      ctx.fillStyle = palette[groupColor.get(node.group) ?? 0];
      const r = Math.max(2.2, s.r * Math.min(1.4, Math.max(0.6, v.k)));
      ctx.beginPath();
      ctx.arc(sx(s.x), sy(s.y), r, 0, Math.PI * 2);
      ctx.fill();
      if (node.id === foc || s.index === activeIdx || (q && matches.has(s.index))) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = node.id === foc ? brass : ink;
        ctx.stroke();
      }
    }

    // Labels. Candidates are tried from the most important down (the page under the mouse, its
    // neighbours, search hits, then the most linked pages) and a label is only drawn when it does
    // not cover one already drawn: so names stay readable at any zoom.
    const showAll = opts.current.labels;
    type Cand = { s: Sim; prio: number };
    const cands: Cand[] = [];
    for (const s2 of sims.current) {
      const node = data.nodes[s2.index];
      const isActive = s2.index === activeIdx;
      const isNear = activeIdx !== undefined && near.has(s2.index);
      const isMatch = Boolean(q) && matches.has(s2.index);
      if (activeIdx !== undefined && !isNear && !isMatch) continue; // while hovering, only the surroundings
      if (!(isActive || isNear || isMatch || showAll)) continue;
      const prio = (isActive ? 1e6 : 0) + (isMatch ? 5e5 : 0) + (isNear ? 1e5 : 0) + node.degree;
      cands.push({ s: s2, prio });
    }
    cands.sort((x, y) => y.prio - x.prio);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const taken: [number, number, number, number][] = [];
    ctx.globalAlpha = 1;
    for (const { s: s2, prio } of cands) {
      const node = data.nodes[s2.index];
      const must = prio >= 1e5; // hovered page, neighbours, search hits are always drawn
      const fontSize = Math.round(Math.min(15, Math.max(11, 11 * v.k)));
      ctx.font = `${s2.index === activeIdx ? "bold " : ""}${fontSize}px Georgia, serif`;
      const wText = ctx.measureText(node.title).width;
      const x = sx(s2.x);
      const y = sy(s2.y) + Math.max(2.2, s2.r * Math.min(1.4, Math.max(0.6, v.k))) + 2;
      const box: [number, number, number, number] = [x - wText / 2 - 3, y - 1, x + wText / 2 + 3, y + fontSize + 3];
      if (box[2] < 0 || box[0] > w || box[3] < 0 || box[1] > h) continue; // off screen
      if (!must && taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box);
      ctx.lineWidth = 3;
      ctx.strokeStyle = bg;
      ctx.strokeText(node.title, x, y);
      ctx.fillStyle = ink;
      ctx.fillText(node.title, x, y);
    }
    ctx.globalAlpha = 1;
  }, [data.nodes, groupColor, indexById, neighbours]);

  /** Animation loop: runs while the simulation is moving or something needs redrawing. */
  const kick = useCallback(() => {
    if (raf.current) return;
    const loop = () => {
      raf.current = 0;
      const moving = alpha.current > 0.01;
      if (moving) {
        step();
        alpha.current *= COOL;
        dirty.current = true;
      }
      // the view glides to its new place (after "Inquadra" or a filter) instead of jumping
      const goal = viewGoal.current;
      let gliding = false;
      if (goal) {
        const v = view.current;
        v.x += (goal.x - v.x) * 0.12;
        v.y += (goal.y - v.y) * 0.12;
        v.k += (goal.k - v.k) * 0.12;
        gliding = Math.abs(goal.x - v.x) + Math.abs(goal.y - v.y) + Math.abs(goal.k - v.k) * 200 > 0.5;
        if (!gliding) (view.current = goal, (viewGoal.current = null));
        dirty.current = true;
      }
      if (dirty.current) {
        draw();
        dirty.current = false;
      }
      if (moving || gliding || dirty.current) raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw]);

  // ---- size, theme changes, cleanup -----------------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const resize = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      fit(false);
      dirty.current = true;
      kick();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const themeObserver = new MutationObserver(() => ((dirty.current = true), kick()));
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    resize();
    return () => {
      ro.disconnect();
      themeObserver.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kick]);

  // search / selection changes only need a redraw
  useEffect(() => {
    dirty.current = true;
    kick();
  }, [query, selected, labels, kick]);

  // ---- pointer handling: hover, click, drag a page, pan, pinch zoom ---------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ mode: "none" | "pan" | "node" | "pinch"; node?: Sim; moved: boolean; startX: number; startY: number; pinch?: number }>({ mode: "none", moved: false, startX: 0, startY: 0 });

  const toWorld = (cx: number, cy: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const v = view.current;
    return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k };
  };
  const nodeAt = (cx: number, cy: number): Sim | null => {
    const p = toWorld(cx, cy);
    const k = view.current.k;
    let best: Sim | null = null;
    let bestD = Infinity;
    for (const s of sims.current) {
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      const hit = Math.max(s.r, 9 / k); // a bit generous: easy to hit with a finger
      if (d < hit && d < bestD) (best = s, bestD = d);
    }
    return best;
  };

  const setHover = (id: string | null) => {
    if (hover.current === id) return;
    hover.current = id;
    dirty.current = true;
    kick();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      Object.assign(g, { mode: "pinch", pinch: Math.hypot(a.x - b.x, a.y - b.y), moved: true });
      return;
    }
    viewGoal.current = null;
    const hit = nodeAt(e.clientX, e.clientY);
    Object.assign(g, { mode: hit ? "node" : "pan", node: hit ?? undefined, moved: false, startX: e.clientX, startY: e.clientY });
    if (hit) hit.pinned = true;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    const prev = pointers.current.get(e.pointerId);
    if (prev) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (!prev || g.mode === "none") {
      // plain mouse hover
      if (e.pointerType === "mouse") {
        const hit = nodeAt(e.clientX, e.clientY);
        setHover(hit ? hit.id : null);
        canvasRef.current!.style.cursor = hit ? "pointer" : "grab";
      }
      return;
    }
    if (g.mode === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (g.pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / g.pinch);
      g.pinch = dist;
      return;
    }
    if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > 4) g.moved = true;
    if (!g.moved) return;
    if (g.mode === "node" && g.node) {
      const p = toWorld(e.clientX, e.clientY);
      g.node.x = p.x;
      g.node.y = p.y;
      g.node.vx = g.node.vy = 0;
      alpha.current = Math.max(alpha.current, REHEAT); // the neighbours follow, gently
    } else if (g.mode === "pan" && prev) {
      view.current.x += e.clientX - prev.x;
      view.current.y += e.clientY - prev.y;
    }
    dirty.current = true;
    kick();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (g.node) g.node.pinned = false;
    if (g.mode === "pinch") {
      if (pointers.current.size < 2) g.mode = "none";
      return;
    }
    if (!g.moved) {
      // a click or a tap
      const hit = g.mode === "node" ? g.node : nodeAt(e.clientX, e.clientY);
      if (hit) {
        const node = data.nodes[hit.index];
        if (e.pointerType === "mouse" || selected === hit.id) router.push(node.url);
        else setSelected(hit.id); // first tap on a phone: select, second tap (or the card's button): open
      } else setSelected(null);
    }
    g.mode = "none";
    g.node = undefined;
  };

  function zoomAt(cx: number, cy: number, factor: number) {
    viewGoal.current = null;
    const r = canvasRef.current!.getBoundingClientRect();
    const v = view.current;
    const k = Math.min(6, Math.max(0.1, v.k * factor));
    const px = cx - r.left;
    const py = cy - r.top;
    v.x = px - ((px - v.x) / v.k) * k;
    v.y = py - ((py - v.y) / v.k) * k;
    v.k = k;
    dirty.current = true;
    kick();
  }

  // wheel needs a non-passive listener to stop the page from scrolling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleGroup = (g: string) =>
    setHiddenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });

  const selectedNode = selected ? data.nodes[indexById.get(selected) ?? -1] : null;
  const focusNode = focusId ? data.nodes[indexById.get(focusId) ?? -1] : null;
  // The legend dots use the same colours as the canvas, through CSS variables (--g0 … --g9).
  const dotColors = (g: string) => `var(--g${groupColor.get(g) ?? 0})`;

  const ico = (name: string) => <span className="graph-ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[name] ?? "" }} />;
  const hiddenCount = hiddenGroups.size;

  return (
    <div className="graph">
      <div className="graph-toolbar">
        <div className="graph-searchbox">
          {ico("search")}
          <input
            type="search"
            className="graph-search"
            placeholder="Cerca una pagina nel grafo…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cerca una pagina nel grafo"
          />
          {query && (
            <button type="button" className="graph-clear" onClick={() => setQuery("")} aria-label="Cancella la ricerca">
              {ico("x")}
            </button>
          )}
        </div>

        <div className="graph-actions" role="group" aria-label="Opzioni del grafo">
          {focusNode && (
            <select className="graph-select" value={depth} onChange={(e) => setDepth(Number(e.target.value) as Depth)} aria-label="Quanto mostrare">
              <option value={0}>Tutto il grafo</option>
              <option value={1}>{focusNode.title}: vicini</option>
              <option value={2}>{focusNode.title}: vicini dei vicini</option>
            </select>
          )}
          <button type="button" className="graph-btn" onClick={() => fit(true)} title="Inquadra tutto">
            {ico("zoom-scan")}
            <span>Inquadra</span>
          </button>
          <button type="button" className={labels ? "graph-btn is-on" : "graph-btn"} onClick={() => setLabels((v) => !v)} aria-pressed={labels} title="Mostra o nascondi i nomi">
            {ico("typography")}
            <span>Nomi</span>
          </button>
          <button type="button" className={orphans ? "graph-btn is-on" : "graph-btn"} onClick={() => setOrphans((v) => !v)} aria-pressed={orphans} title="Pagine senza collegamenti">
            {ico("link-off")}
            <span>Isolate</span>
          </button>
          <button type="button" className={panelOpen ? "graph-btn is-on" : "graph-btn"} onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen} title="Scegli le cartelle da mostrare">
            {ico("filter")}
            <span>Cartelle{hiddenCount > 0 ? ` (${data.groups.length - hiddenCount}/${data.groups.length})` : ""}</span>
          </button>
        </div>
      </div>

      {panelOpen && (
        <div className="graph-panel">
          <div className="graph-panel-head">
            <span>Cartelle mostrate</span>
            <button type="button" className="graph-link-btn" onClick={() => setHiddenGroups(new Set())}>
              Tutte
            </button>
            <button type="button" className="graph-link-btn" onClick={() => setHiddenGroups(new Set(data.groups))}>
              Nessuna
            </button>
          </div>
          <ul className="graph-legend">
            {data.groups.map((g) => {
              const on = !hiddenGroups.has(g);
              return (
                <li key={g}>
                  <button type="button" className={on ? "graph-chip is-on" : "graph-chip"} aria-pressed={on} onClick={() => toggleGroup(g)} style={{ "--chip": dotColors(g) } as React.CSSProperties}>
                    <span className="graph-dot" />
                    {g}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="graph-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="graph-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          role="img"
          aria-label="Grafo dei collegamenti tra le pagine"
        />
        {visible.length === 0 && <p className="graph-empty">Nessuna pagina da mostrare con questi filtri.</p>}
        {selectedNode && (
          <div className="graph-card">
            <strong>{selectedNode.title}</strong>
            <span className="muted"> · {selectedNode.degree} collegamenti</span>
            <button type="button" className="button button-small" onClick={() => router.push(selectedNode.url)}>
              Apri
            </button>
          </div>
        )}
      </div>
      <p className="graph-hint">
        {visible.length} pagine · trascina per spostarti, rotellina o due dita per ingrandire, clicca una pagina per aprirla.
      </p>
    </div>
  );
}
