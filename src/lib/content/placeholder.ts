import { typeOf } from "@/lib/properties/schema";
import type { Note } from "./types";

/** Which placeholder picture (public/img/placeholders/<kind>.png) goes with which type of page. */
const KIND_BY_TYPE: Record<string, string> = {
  PG: "persona",
  NPC: "persona",
  "NPC-Araldo": "persona",
  "Persona Reale": "persona",
  "Voce bestiario": "creatura",
  "Specie Senziente": "creatura",
  Posto: "luogo",
  Geografia: "luogo",
  Nazione: "luogo",
  Oggetti: "oggetto",
  Documento: "documento",
  Lettere: "documento",
  Sogno: "documento",
  Quest: "documento",
  Manuale: "documento",
  "Sessione - riassunto": "documento",
  "Sessione - trascrizione": "documento",
  Famiglia: "fazione",
  Organizzazione: "fazione",
  Religione: "fazione",
  "Corpo Celeste": "astro",
  Dio: "dio",
  Cibo: "cibo",
  Pianta: "pianta",
};

/** The picture shown for a page that has none of its own. */
export function placeholderUrl(note: Note): string {
  const kind = KIND_BY_TYPE[typeOf(note.frontmatter)?.name ?? ""] ?? "generico";
  return `/img/placeholders/${kind}.png`;
}
