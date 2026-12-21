"use client";

import { useEffect, useRef, useState } from "react";

interface Preview {
  title: string;
  excerpt: string;
  image: string | null;
  type: string | null;
}

/**
 * A small card with picture and first lines when the mouse rests on a link to another page
 * (like Wikipedia). Only for devices with a real pointer: on a phone a tap just opens the page.
 */
export default function LinkPreviews() {
  const [card, setCard] = useState<{ data: Preview; x: number; y: number; above: boolean } | null>(null);
  const cache = useRef(new Map<string, Promise<Preview | null>>());

  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLAnchorElement | null = null;

    const load = (href: string) => {
      let p = cache.current.get(href);
      if (!p) {
        p = fetch("/api/preview?u=" + encodeURIComponent(href))
          .then((r) => (r.ok ? (r.json() as Promise<Preview>) : null))
          .catch(() => null);
        cache.current.set(href, p);
      }
      return p;
    };

    const hide = () => {
      clearTimeout(timer);
      current = null;
      setCard(null);
    };

    const onOver = (e: PointerEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>(".prose a.wikilink, .rail a, .infobox a:not(.external)");
      if (!a || a === current) return;
      const href = a.getAttribute("href") ?? "";
      if (!href.startsWith("/") || href.startsWith("/api") || a.target === "_blank") return;
      if (href.split("#")[0] === window.location.pathname) return; // a link to this very page
      current = a;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const data = await load(href);
        if (!data || current !== a) return;
        const r = a.getBoundingClientRect();
        const below = window.innerHeight - r.bottom;
        setCard({
          data,
          x: Math.min(Math.max(8, r.left), window.innerWidth - 360),
          y: below > 190 ? r.bottom + 8 : r.top - 8,
          above: below <= 190,
        });
      }, 350);
    };
    const onOut = (e: PointerEvent) => {
      const a = (e.target as HTMLElement).closest("a");
      if (a && a === current) hide();
    };
    const onScroll = () => current && hide();

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("click", hide);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("click", hide);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  if (!card) return null;
  const { data } = card;
  return (
    <div className="link-preview" style={{ left: card.x, top: card.y, transform: card.above ? "translateY(-100%)" : undefined }} role="tooltip">
      {data.image && <img src={data.image} alt="" className="link-preview-img" />}
      <div className="link-preview-text">
        <strong>{data.title}</strong>
        {data.type && <span className="link-preview-type">{data.type}</span>}
        {data.excerpt && <p>{data.excerpt}</p>}
      </div>
    </div>
  );
}
