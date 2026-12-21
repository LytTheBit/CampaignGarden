import { supabaseUrl } from "./supabase/config";

export interface PdfConfig {
  url: string;
  title: string;
}

/** Storage bucket that holds images and PDFs uploaded from the editor. */
export const UPLOAD_BUCKET = "uploads";

/** Prefix that marks an uploaded file inside an embed: ![[up:<user id>/<file>|options]] */
export const UPLOAD_PREFIX = "up:";

export const MAX_IMAGE_SOURCE_BYTES = 20 * 1024 * 1024;
export const MAX_GIF_BYTES = 8 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_WIDTH = 1600;

/** <user id>/<name>.<ext> with a conservative character set (what the uploader produces). */
const UPLOAD_PATH_RE = /^[0-9a-f-]{36}\/[a-z0-9][a-z0-9-]{0,80}\.(webp|png|jpg|gif|pdf)$/;

export const isUploadPath = (path: string) => UPLOAD_PATH_RE.test(path);
export const isPdfPath = (path: string) => path.endsWith(".pdf");

/** Public URL of an uploaded file, or null for an invalid path / missing Supabase config. */
export function uploadUrl(path: string): string | null {
  if (!supabaseUrl || !isUploadPath(path)) return null;
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${UPLOAD_BUCKET}/${path}`;
}

/** "Mappa del Nord (v2).PNG" -> "mappa-del-nord-v2" */
export function safeBaseName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  const slug = base
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "file";
}

export function randomSuffix(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
