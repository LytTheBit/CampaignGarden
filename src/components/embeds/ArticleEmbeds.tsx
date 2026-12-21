"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapConfig } from "@/lib/maps/types";
import type { PdfConfig } from "@/lib/uploads";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <p className="hint">Carico la mappa…</p>,
});
const PdfBook = dynamic(() => import("./PdfBook"), {
  ssr: false,
  loading: () => <p className="hint">Carico il PDF…</p>,
});

/**
 * The page text is server-rendered HTML with an empty placeholder for every map.
 * This mounts the interactive maps into those placeholders.
 */
export default function ArticleEmbeds({ maps, pdfs = [] }: { maps: MapConfig[]; pdfs?: PdfConfig[] }) {
  const [hosts, setHosts] = useState<Map<number, HTMLElement>>(new Map());
  const [pdfHosts, setPdfHosts] = useState<Map<number, HTMLElement>>(new Map());

  useEffect(() => {
    const found = new Map<number, HTMLElement>();
    document.querySelectorAll<HTMLElement>('[data-embed="map"]').forEach((node) => {
      const index = Number(node.dataset.index);
      if (Number.isInteger(index)) found.set(index, node);
    });
    setHosts(found);

    const foundPdfs = new Map<number, HTMLElement>();
    document.querySelectorAll<HTMLElement>('[data-embed="pdf"]').forEach((node) => {
      const index = Number(node.dataset.index);
      if (Number.isInteger(index)) {
        node.replaceChildren(); // drop the plain-link fallback once the book mounts
        foundPdfs.set(index, node);
      }
    });
    setPdfHosts(foundPdfs);
  }, [maps, pdfs]);

  return (
    <>
      {maps.map((config, i) => {
        const host = hosts.get(i);
        return host ? createPortal(<MapView config={config} />, host, `map-${i}`) : null;
      })}
      {pdfs.map((pdf, i) => {
        const host = pdfHosts.get(i);
        return host ? createPortal(<PdfBook url={pdf.url} title={pdf.title} />, host, `pdf-${i}`) : null;
      })}
    </>
  );
}
