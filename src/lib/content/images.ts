const EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "avif", "svg"];

/**
 * Finds an image by file name (any folder). Forgiving on purpose, like a reader would be:
 * "%20" is decoded, the case is ignored and, if no file has exactly that name, the same name with
 * another image extension is used (a note says "Map.png" but the file is "Map.jpeg").
 */
export function lookupImage(images: Map<string, string>, raw: string): string | undefined {
  let name = raw.trim();
  try {
    name = decodeURIComponent(name);
  } catch {
    /* not percent-encoded */
  }
  name = (name.split("/").pop() ?? name).normalize("NFC").toLowerCase();
  const exact = images.get(name);
  if (exact) return exact;
  const stem = name.replace(/\.(png|jpe?g|webp|gif|avif|svg)$/, "");
  for (const ext of EXTENSIONS) {
    const hit = images.get(`${stem}.${ext}`);
    if (hit) return hit;
  }
  return undefined;
}
