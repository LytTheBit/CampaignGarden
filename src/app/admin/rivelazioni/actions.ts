"use server";

import { getViewer } from "@/lib/auth/viewer";
import { siteOrigin } from "@/lib/auth/siteOrigin";
import { displayTitle } from "@/lib/content/title";
import { noteImageUrl } from "@/lib/content/preview";
import { makeNotePublic } from "@/lib/content/publish";
import { getVault } from "@/lib/content/vault";
import { categoryOf } from "@/lib/reveal/catalog";
import { descriptionParagraphs, escapeHtml, joinTexts, packMessages, textOf, type TelegramText } from "@/lib/reveal/description";
import { loadPhotoAsJpeg, sendTelegramMessage, sendTelegramPhoto, telegramConfigured } from "@/lib/reveal/telegram";

/** Telegram allows 1024 characters under a picture. */
const CAPTION_LIMIT = 1000;

export interface RevealInput {
  path: string;
  /** Make the page public first, if it is not. */
  publish: boolean;
  /** Add the link to the page under the picture. */
  link: boolean;
  /** Send only the picture: no name, no link, and the page is NOT published. */
  hideName: boolean;
  /** Add the page's base text (what comes after the infobox, before the first heading). */
  description: boolean;
}

export type RevealResult = { ok: true; published: boolean; warning?: string } | { ok: false; error: string };

/** Sends a page's picture to the players' Telegram group. Master only. */
export async function sendReveal(input: RevealInput): Promise<RevealResult> {
  const viewer = await getViewer();
  if (viewer.role !== "master") return { ok: false, error: "Solo il Master può inviare." };
  if (!telegramConfigured()) return { ok: false, error: "Bot Telegram non configurato: mancano TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID." };

  const vault = await getVault("master");
  const note = vault.notes.find((n) => n.path === String(input.path));
  if (!note || !categoryOf(note)) return { ok: false, error: "Pagina non trovata o non inviabile." };

  // "Nascondi nome" wins: no name, no link, and the page stays as it is.
  const hideName = Boolean(input.hideName);
  const wantPublish = !hideName && Boolean(input.publish);
  const wantLink = !hideName && Boolean(input.link);

  // Publish BEFORE sending: if it fails nothing is sent, so the players never get a link to a hidden page.
  let published = false;
  if (wantPublish && note.visibility !== "public") {
    const r = await makeNotePublic(viewer, note);
    if (r.error) return { ok: false, error: r.error };
    published = true;
  }
  const isPublic = note.visibility === "public" || published;

  const origin = await siteOrigin();

  // What is written: [name] [base text] [link]. Under the picture when it fits, else as messages after it.
  const nameText = hideName ? null : textOf(`<b>${escapeHtml(displayTitle(note.title).slice(0, 200))}</b>`);
  const linkText = wantLink ? textOf(`<a href="${escapeHtml(origin + note.url)}">Apri la pagina</a>`) : null;
  const paragraphs = input.description ? descriptionParagraphs(note) : [];
  const nameAndLink = [nameText, linkText].filter((t): t is TelegramText => Boolean(t));

  let caption: TelegramText | undefined;
  let messages: TelegramText[] = [];
  if (paragraphs.length === 0) {
    if (nameAndLink.length) caption = joinTexts(nameAndLink, "\n");
  } else {
    const together = joinTexts([...(nameText ? [nameText] : []), ...paragraphs, ...(linkText ? [linkText] : [])]);
    if (together.plain.length <= CAPTION_LIMIT) {
      caption = together;
    } else {
      // Too long for a caption: name under the picture, the text in messages, the link at the very end.
      if (nameText) caption = nameText;
      messages = packMessages([...paragraphs, ...(linkText ? [linkText] : [])]);
    }
  }

  const imageUrl = noteImageUrl(note, vault, true);
  const photo = imageUrl ? await loadPhotoAsJpeg(origin, imageUrl) : null;

  let warning: string | undefined;
  if (!photo) {
    // No picture: everything goes out as text.
    const all = [...(caption ? [caption] : []), ...messages];
    if (all.length === 0) return { ok: false, error: "Immagine non disponibile e nessun testo da inviare." };
    caption = undefined;
    messages = packMessages(all);
    warning = "L'immagine non si è caricata: è stato inviato solo il testo.";
  }

  let sent = 0;
  if (photo) {
    const r = await sendTelegramPhoto(photo, caption);
    if (!r.ok) return { ok: false, error: r.error };
    sent++;
  }
  for (const message of messages) {
    const r = await sendTelegramMessage(message);
    if (!r.ok) return { ok: false, error: sent ? `Inviata solo una parte del messaggio. ${r.error}` : r.error };
    sent++;
  }

  if (wantLink && !isPublic) warning = (warning ? warning + " " : "") + "La pagina è ancora nascosta ai giocatori: il link non si aprirà.";
  return { ok: true, published, warning };
}
