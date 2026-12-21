"use client";

import { useEffect } from "react";

/** Removes the query string (e.g. "?inviata=1") after the page has shown its one-off notice. */
export default function ClearQuery({ to }: { to: string }) {
  useEffect(() => {
    window.history.replaceState(null, "", to);
  }, [to]);
  return null;
}
