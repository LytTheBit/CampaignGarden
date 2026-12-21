import type { Note } from "./types";

const loose = (s: string) => s.normalize("NFC").trim().toLowerCase();

/**
 * Text shown for a plain [[link]] (no alias): the page's CURRENT title when the link was written
 * with one of its former names, so renaming a page updates how every other page mentions it.
 * Otherwise the link text stays as written.
 */
export function linkLabel(written: string, found: Note | undefined): string {
  if (!found?.formerTitles?.length) return written;
  const w = loose(written);
  return found.formerTitles.some((t) => loose(t) === w) ? found.title : written;
}
