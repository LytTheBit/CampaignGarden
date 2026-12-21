import "server-only";
import sharp from "sharp";
import type { TelegramText } from "./description";

/**
 * Telegram bot client, used only by the Master's "Rivelazioni" panel.
 * Env (server only, never NEXT_PUBLIC_): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, optional TELEGRAM_THREAD_ID
 * (the topic id, for groups with topics).
 */
export type TelegramResult = { ok: true } | { ok: false; error: string };

export const telegramConfigured = (): boolean => Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

async function call(method: "sendPhoto" | "sendMessage", form: FormData): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return { ok: false, error: "Bot Telegram non configurato (mancano TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID)." };
  form.set("chat_id", chat);
  if (process.env.TELEGRAM_THREAD_ID) form.set("message_thread_id", process.env.TELEGRAM_THREAD_ID);
  try {
    // The token is part of the URL: never log the URL or the raw error.
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (res.ok && json?.ok) return { ok: true };
    return { ok: false, error: `Telegram ha risposto: ${json?.description ?? res.status}` };
  } catch (err) {
    console.error("[telegram] request failed:", err instanceof Error ? err.name : "unknown");
    return { ok: false, error: "Impossibile contattare Telegram. Riprova." };
  }
}

/** The markup is generated from user notes: if Telegram cannot parse it, the same text is sent again as plain text. */
const isParseError = (r: TelegramResult) => !r.ok && /parse entities|can't find end/i.test(r.error);

export async function sendTelegramPhoto(photo: Buffer, caption?: TelegramText): Promise<TelegramResult> {
  const attempt = (html: boolean) => {
    const form = new FormData();
    // A neutral file name: the page's name must not leak when the DM hides it.
    form.set("photo", new Blob([new Uint8Array(photo)], { type: "image/jpeg" }), "image.jpg");
    if (caption) {
      form.set("caption", html ? caption.html : caption.plain);
      if (html) form.set("parse_mode", "HTML");
    }
    return call("sendPhoto", form);
  };
  const first = await attempt(true);
  return caption && isParseError(first) ? attempt(false) : first;
}

export async function sendTelegramMessage(text: TelegramText): Promise<TelegramResult> {
  const attempt = (html: boolean) => {
    const form = new FormData();
    form.set("text", html ? text.html : text.plain);
    if (html) form.set("parse_mode", "HTML");
    form.set("link_preview_options", JSON.stringify({ is_disabled: true }));
    return call("sendMessage", form);
  };
  const first = await attempt(true);
  return isParseError(first) ? attempt(false) : first;
}

/**
 * Downloads a picture of the site and turns it into a JPEG that Telegram always accepts
 * (max 1280 px, flat background, well under the 10 MB limit). Null when it cannot be loaded.
 * It is uploaded as bytes, so it works even when Telegram could not reach the site by itself.
 */
export async function loadPhotoAsJpeg(origin: string, urlPath: string): Promise<Buffer | null> {
  try {
    const res = await fetch(origin + urlPath, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!res.ok) return null;
    const input = Buffer.from(await res.arrayBuffer());
    return await sharp(input)
      .rotate()
      .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } catch (err) {
    console.error("[telegram] could not prepare the picture:", err instanceof Error ? err.name : "unknown");
    return null;
  }
}
