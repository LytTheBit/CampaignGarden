import { slugSegment } from "./slug";

/** Top-level URL names used by the app itself; a note cannot live under them. */
const RESERVED_ROOTS = new Set(["admin", "api", "login", "auth", "modifica", "nuova-pagina", "proposte", "profilo", "cosmo", "calendario", "vendor", "img"]);

const BAD_CHARS = /[\\:*?"<>|\u0000-\u001f]/g;
const MAX_SEGMENT = 100;
const MAX_DEPTH = 6;

function cleanSegment(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(BAD_CHARS, "")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim();
}

/** Builds a vault path ("Folder/Sub/Title") from user input, or explains what is wrong. */
export function buildNewPath(folder: string, title: string): { path: string } | { error: string } {
  const cleanTitle = cleanSegment(title.replace(/\//g, " "));
  if (!cleanTitle) return { error: "Scrivi un titolo per la pagina." };

  const segments = [...folder.split("/").map(cleanSegment).filter(Boolean), cleanTitle];
  if (segments.length > MAX_DEPTH) return { error: "Troppe sottocartelle." };
  for (const seg of segments) {
    if (seg === "." || seg === ".." || seg.startsWith(".")) return { error: "Nome non valido." };
    if (seg.length > MAX_SEGMENT) return { error: "Un nome è troppo lungo (massimo 100 caratteri)." };
  }
  if (RESERVED_ROOTS.has(slugSegment(segments[0]))) {
    return { error: `Il nome "${segments[0]}" è riservato: scegli un'altra cartella.` };
  }
  return { path: segments.join("/") };
}

/** Validates a new title for an existing page (the folder never changes on a rename). */
export function cleanTitle(raw: string, isRoot: boolean): { title: string } | { error: string } {
  const title = cleanSegment(raw.replace(/\//g, " "));
  if (!title) return { error: "Il titolo non può essere vuoto." };
  if (title.startsWith(".")) return { error: "Titolo non valido." };
  if (title.length > MAX_SEGMENT) return { error: "Il titolo è troppo lungo (massimo 100 caratteri)." };
  if (isRoot && RESERVED_ROOTS.has(slugSegment(title))) return { error: `Il nome "${title}" è riservato: scegli un altro titolo.` };
  return { title };
}
