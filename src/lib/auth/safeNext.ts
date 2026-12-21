/** Accepts only same-site relative paths, so "?next=" can never become an open redirect. */
export function safeNext(value: unknown): string {
  const s = typeof value === "string" ? value : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : "/";
}
