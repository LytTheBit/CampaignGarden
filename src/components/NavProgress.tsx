"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Thin bar at the top of the window while the next page loads, so a click gets an answer at once
 * even when the server needs a moment. Starts on a click on an internal link, ends when the address
 * changes (or after 12 s, in case the navigation was cancelled).
 */
export default function NavProgress() {
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);

  useEffect(() => setLoading(false), [pathname]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onClick = (e: MouseEvent) => {
      // Capture phase: runs before next/link handles the click (and calls preventDefault).
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return; // same page (anchors, #sections)
      if (/\.(html|pdf|png|jpe?g|webp|gif|svg)$/i.test(url.pathname)) return; // static files
      setLoading(true);
      clearTimeout(timer);
      timer = setTimeout(() => setLoading(false), 12000);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimeout(timer);
    };
  }, []);

  return <div className={loading ? "nav-progress is-loading" : "nav-progress"} aria-hidden="true" />;
}
