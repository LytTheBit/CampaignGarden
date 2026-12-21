/** ASCII-only slug for one path segment ("Dea del acqua" -> "dea-del-acqua"). */
export function slugSegment(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "x"
  );
}

export function pathToSlug(path: string): string {
  return path.split("/").map(slugSegment).join("/");
}

/**
 * Encodes a public file path for a URL. Parentheses stay literal: Next.js does not find
 * files for "%28" / "%29" in the path, and folders like "(0) Immagini" are common.
 */
export function encodeMarkdownPath(path: string): string {
  return path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}
