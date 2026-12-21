"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface Props {
  userId: string;
  hasAvatar: boolean;
  saveAvatar: (path: string) => Promise<{ error?: string }>;
  removeAvatar: () => Promise<{ error?: string }>;
}

const SIZE = 256;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 250 * 1024;

/** Centre-crops to a square, shrinks to 256 px and re-encodes (WebP when the browser can). */
async function toSquareBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  for (const quality of [0.88, 0.7, 0.5]) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", quality));
    if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob;
  }
  const png = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (png && png.size <= MAX_UPLOAD_BYTES) return png;
  throw new Error("too-big");
}

export default function AvatarUploader({ userId, hasAvatar, saveAvatar, removeAvatar }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error" | "ok"; text?: string }>({ kind: "idle" });

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return setStatus({ kind: "error", text: "Scegli un file immagine." });
    if (file.size > MAX_SOURCE_BYTES) return setStatus({ kind: "error", text: "L'immagine è troppo grande (massimo 12 MB)." });

    setStatus({ kind: "busy", text: "Carico l'immagine…" });
    try {
      const blob = await toSquareBlob(file);
      const ext = blob.type === "image/webp" ? "webp" : "png";
      const path = `${userId}/${Date.now()}.${ext}`;
      const { error } = await createClient().storage.from("avatars").upload(path, blob, { contentType: blob.type });
      if (error) throw new Error("upload");
      const saved = await saveAvatar(path);
      if (saved.error) throw new Error(saved.error);
      setStatus({ kind: "ok", text: "Avatar aggiornato." });
      router.refresh();
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setStatus({
        kind: "error",
        text:
          code === "too-big"
            ? "Non riesco a ridurre abbastanza l'immagine: provane un'altra."
            : "Caricamento non riuscito. Riprova con un'altra immagine (JPG, PNG o WebP).",
      });
    }
  }

  async function onRemove() {
    setStatus({ kind: "busy", text: "Rimuovo…" });
    const res = await removeAvatar();
    setStatus(res.error ? { kind: "error", text: res.error } : { kind: "ok", text: "Avatar rimosso." });
    router.refresh();
  }

  return (
    <div className="avatar-uploader">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onPick} hidden />
      <div className="avatar-uploader-buttons">
        <button type="button" className="button button-small" onClick={() => input.current?.click()} disabled={status.kind === "busy"}>
          {hasAvatar ? "Cambia immagine" : "Carica immagine"}
        </button>
        {hasAvatar && (
          <button type="button" className="button button-small button-secondary" onClick={onRemove} disabled={status.kind === "busy"}>
            Rimuovi
          </button>
        )}
      </div>
      <p className="hint">L&apos;immagine viene ritagliata al centro in un quadrato.</p>
      {status.text && (
        <p className={status.kind === "error" ? "notice notice-error" : "notice"} role={status.kind === "error" ? "alert" : "status"}>
          {status.text}
        </p>
      )}
    </div>
  );
}
