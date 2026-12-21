"use client";

import { createClient } from "@/lib/supabase/client";
import {
  MAX_GIF_BYTES,
  MAX_IMAGE_SOURCE_BYTES,
  MAX_IMAGE_WIDTH,
  MAX_PDF_BYTES,
  UPLOAD_BUCKET,
  UPLOAD_PREFIX,
  randomSuffix,
  safeBaseName,
} from "@/lib/uploads";

/** Largest image we keep after re-encoding (keeps pages light on phones). */
const MAX_IMAGE_OUTPUT_BYTES = 2 * 1024 * 1024;

export class UploadError extends Error {}

const EXT_BY_TYPE: Record<string, string> = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" };

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));

/** Shrinks to MAX_IMAGE_WIDTH and re-encodes (WebP when the browser can, else JPEG/PNG). */
async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new UploadError("Il browser non riesce a elaborare l'immagine.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  let best: Blob | null = null;
  for (const quality of [0.86, 0.72, 0.55]) {
    const blob = await toBlob(canvas, "image/webp", quality);
    if (!blob || !(blob.type in EXT_BY_TYPE)) break; // WebP not supported here
    best = blob;
    if (blob.size <= MAX_IMAGE_OUTPUT_BYTES) return blob;
  }
  if (!best) {
    const jpeg = await toBlob(canvas, "image/jpeg", 0.82);
    if (jpeg && jpeg.size <= MAX_IMAGE_OUTPUT_BYTES) return jpeg;
    const png = await toBlob(canvas, "image/png");
    if (png && png.size <= MAX_IMAGE_OUTPUT_BYTES) return png;
  }
  throw new UploadError("Non riesco a ridurre abbastanza l'immagine: provane una più piccola.");
}

/**
 * Uploads one image or PDF to the `uploads` bucket (folder = your user id) and returns the
 * markdown to put in the page: ![[up:<user id>/<name>.<ext>]]
 */
export async function uploadMedia(file: File, userId: string): Promise<string> {
  let body: Blob;
  let ext: string;

  if (file.type === "application/pdf") {
    if (file.size > MAX_PDF_BYTES) throw new UploadError("Il PDF è troppo grande (massimo 25 MB). Per i file più grandi caricali su OneDrive o Google Drive e usa il pulsante Incorpora.");
    body = file;
    ext = "pdf";
  } else if (file.type === "image/gif") {
    if (file.size > MAX_GIF_BYTES) throw new UploadError("La GIF è troppo grande (massimo 8 MB).");
    body = file;
    ext = "gif";
  } else if (file.type.startsWith("image/")) {
    if (file.size > MAX_IMAGE_SOURCE_BYTES) throw new UploadError("L'immagine è troppo grande (massimo 20 MB).");
    try {
      body = await shrinkImage(file);
    } catch (err) {
      if (err instanceof UploadError) throw err;
      throw new UploadError("Formato non leggibile: usa JPG, PNG, WebP o GIF.");
    }
    ext = EXT_BY_TYPE[body.type] ?? "png";
  } else {
    throw new UploadError("Puoi caricare immagini (JPG, PNG, WebP, GIF) o PDF.");
  }

  const name = `${safeBaseName(file.name)}-${randomSuffix()}.${ext}`;
  const path = `${userId}/${name}`;
  const { error } = await createClient()
    .storage.from(UPLOAD_BUCKET)
    .upload(path, body, { contentType: body.type || (ext === "pdf" ? "application/pdf" : undefined) });
  if (error) throw new UploadError("Caricamento non riuscito. Riprova tra poco.");
  return `![[${UPLOAD_PREFIX}${path}]]`;
}
