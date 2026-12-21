import { createHash } from "node:crypto";

export const sha1 = (text: string): string => createHash("sha1").update(text).digest("hex");

/** JSON with sorted keys, so the same data always gives the same string. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Fingerprint of a note file (body + frontmatter): a web edit is only valid while it is unchanged. */
export const fileFingerprint = (body: string, frontmatter: Record<string, unknown>): string =>
  sha1(body + "\u0000" + stableStringify(frontmatter));
