"use client";

import { useEffect } from "react";

/**
 * Wikipedia-style collapsible sections. The server wraps every top-level "## heading" and the
 * text under it in <section class="fold">; this makes the headings clickable.
 *  - phones (narrow screens): sections start closed, a tap opens them  -> class "is-open"
 *  - computers: sections start open, a click closes them              -> class "is-closed"
 * CSS does the hiding (globals.css, ".fold"), so nothing flickers before this script runs.
 */
const NARROW = "(max-width: 860px)";

export default function SectionFolds() {
  useEffect(() => {
    const folds = Array.from(document.querySelectorAll<HTMLElement>(".prose > section.fold"));
    if (folds.length === 0) return;
    const narrow = () => window.matchMedia(NARROW).matches;
    const isOpen = (f: HTMLElement) => (narrow() ? f.classList.contains("is-open") : !f.classList.contains("is-closed"));

    const sync = (f: HTMLElement) => {
      const head = f.querySelector<HTMLElement>(":scope > .fold-head");
      head?.setAttribute("aria-expanded", String(isOpen(f)));
    };
    const setOpen = (f: HTMLElement, open: boolean) => {
      if (narrow()) f.classList.toggle("is-open", open);
      else f.classList.toggle("is-closed", !open);
      sync(f);
    };

    folds.forEach((f) => {
      const head = f.querySelector<HTMLElement>(":scope > .fold-head");
      if (!head) return;
      head.setAttribute("role", "button");
      head.setAttribute("tabindex", "0");
      sync(f);
    });

    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("a")) return; // a link inside the heading still works
      const head = target.closest<HTMLElement>(".prose > section.fold > .fold-head");
      if (!head) return;
      const f = head.parentElement as HTMLElement;
      setOpen(f, !isOpen(f));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const head = (e.target as HTMLElement).closest<HTMLElement>(".prose > section.fold > .fold-head");
      if (!head) return;
      e.preventDefault();
      const f = head.parentElement as HTMLElement;
      setOpen(f, !isOpen(f));
    };
    // Following a link to "#a-heading" (table of contents, backlinks) opens the section it is in.
    const openForHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      const f = el?.closest<HTMLElement>(".prose > section.fold");
      if (f && !isOpen(f)) {
        setOpen(f, true);
        el?.scrollIntoView();
      }
    };
    const onResize = () => folds.forEach(sync);

    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", openForHash);
    window.addEventListener("resize", onResize);
    openForHash();
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", openForHash);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return null;
}
