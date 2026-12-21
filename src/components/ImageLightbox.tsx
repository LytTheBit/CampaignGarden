"use client";

import { useEffect, useState } from "react";

/**
 * A click on a picture inside a page shows it full screen (click, Esc or the X to close).
 * Pictures that are links, and the pictures of cards, keep their normal behaviour.
 */
export default function ImageLightbox() {
  const [shown, setShown] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const img = (e.target as HTMLElement).closest<HTMLImageElement>(".prose img, .infobox img");
      if (!img || img.closest("a, .dg-cards, .no-zoom, .graph, .map-embed")) return;
      setShown({ src: img.currentSrc || img.src, alt: img.alt });
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setShown(null);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!shown) return null;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={shown.alt || "Immagine"} onClick={() => setShown(null)}>
      <button type="button" className="lightbox-close" aria-label="Chiudi" onClick={() => setShown(null)}>
        ×
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shown.src} alt={shown.alt} />
      {shown.alt && <p className="lightbox-caption">{shown.alt}</p>}
    </div>
  );
}
