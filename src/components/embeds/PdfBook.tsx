"use client";

import { useEffect, useRef, useState } from "react";
import type { PageFlip } from "page-flip";

/** Pages beyond this are not rendered (a very long PDF would freeze a phone); the link stays. */
const MAX_PAGES = 80;
const RENDER_WIDTH = 900; // px of each rendered page image

interface Props {
  url: string;
  title: string;
}

/**
 * Shows a PDF as a book you can leaf through. Pages are drawn once by pdf.js into images,
 * then StPageFlip animates the page turns (click or drag a corner, or use the arrows).
 */
export default function PdfBook({ url, title }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const book = useRef<PageFlip | null>(null);
  const [status, setStatus] = useState<{ kind: "loading" | "ready" | "error"; text?: string }>({ kind: "loading", text: "Carico il PDF…" });
  const [page, setPage] = useState({ index: 0, count: 0 });
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const doc = await pdfjs.getDocument({ url }).promise;
        if (cancelled) return;

        const total = Math.min(doc.numPages, MAX_PAGES);
        setTruncated(doc.numPages > MAX_PAGES);

        const images: string[] = [];
        let ratio = 1.4;
        for (let n = 1; n <= total; n++) {
          if (cancelled) return;
          setStatus({ kind: "loading", text: `Preparo le pagine… ${n}/${total}` });
          const pdfPage = await doc.getPage(n);
          const base = pdfPage.getViewport({ scale: 1 });
          if (n === 1) ratio = base.height / base.width;
          const viewport = pdfPage.getViewport({ scale: RENDER_WIDTH / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          await pdfPage.render({ canvas, viewport }).promise;
          const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
          if (!blob) throw new Error("render");
          const objectUrl = URL.createObjectURL(blob);
          objectUrls.push(objectUrl);
          images.push(objectUrl);
        }
        if (cancelled || !host.current) return;

        const { PageFlip } = await import("page-flip");
        const width = 450;
        const flip = new PageFlip(host.current, {
          width,
          height: Math.round(width * ratio),
          size: "stretch",
          minWidth: 220,
          maxWidth: 700,
          minHeight: 300,
          maxHeight: 1100,
          showCover: true,
          mobileScrollSupport: true,
          maxShadowOpacity: 0.45,
          flippingTime: 700,
        });
        flip.loadFromImages(images);
        flip.on("flip", (e) => setPage((p) => ({ ...p, index: Number(e.data) })));
        book.current = flip;
        setPage({ index: 0, count: images.length });
        setStatus({ kind: "ready" });
      } catch {
        if (!cancelled) setStatus({ kind: "error", text: "Non riesco ad aprire il PDF." });
      }
    })();

    return () => {
      cancelled = true;
      book.current?.destroy();
      book.current = null;
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [url]);

  const ready = status.kind === "ready";

  return (
    <figure className="pdf-book">
      {status.kind !== "ready" && (
        <p className={status.kind === "error" ? "notice notice-error" : "hint"} role={status.kind === "error" ? "alert" : "status"}>
          {status.text}
        </p>
      )}
      <div ref={host} className="pdf-book-stage" hidden={!ready} />
      <figcaption className="pdf-book-bar">
        <span className="pdf-book-title">{title}</span>
        {ready && (
          <span className="pdf-book-controls">
            <button type="button" className="button button-small button-secondary" onClick={() => book.current?.flipPrev()} disabled={page.index <= 0} aria-label="Pagina precedente">
              ‹
            </button>
            <span className="pdf-book-count">
              {Math.min(page.index + 1, page.count)} / {page.count}
            </span>
            <button type="button" className="button button-small button-secondary" onClick={() => book.current?.flipNext()} disabled={page.index >= page.count - 1} aria-label="Pagina successiva">
              ›
            </button>
          </span>
        )}
        <a href={url} target="_blank" rel="noopener noreferrer">
          {truncated ? `Apri il PDF completo (mostrate le prime ${MAX_PAGES} pagine)` : "Apri il PDF"}
        </a>
      </figcaption>
    </figure>
  );
}
