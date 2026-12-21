/**
 * Sites whose pages may be shown inside a note with an ```incorpora block (or a legacy <iframe>).
 * Used for big files that cannot be uploaded here, e.g. rulebooks shared from OneDrive.
 * Subdomains are allowed (so "contoso-my.sharepoint.com" matches "sharepoint.com").
 */
const ALLOWED = [
  "1drv.ms",
  "onedrive.live.com",
  "sharepoint.com",
  "drive.google.com",
  "docs.google.com",
  "youtube.com",
  "youtube-nocookie.com",
  "player.vimeo.com",
];

/** Returns the cleaned https URL if its host is allowed, otherwise null. */
export function safeEmbedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  return ALLOWED.some((h) => host === h || host.endsWith("." + h)) ? url.toString() : null;
}
