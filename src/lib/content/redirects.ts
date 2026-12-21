import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

let cache: Map<string, string> | undefined;

/** config/redirects.yaml: old address -> new address (both without the leading slash). */
function load(): Map<string, string> {
  if (cache) return cache;
  cache = new Map();
  try {
    const doc = yaml.load(fs.readFileSync(path.join(process.cwd(), "config", "redirects.yaml"), "utf8")) as { redirects?: Record<string, string> } | null;
    for (const [from, to] of Object.entries(doc?.redirects ?? {})) {
      if (typeof to === "string") cache.set(from.replace(/^\/+|\/+$/g, "").toLowerCase(), to.replace(/^\/+|\/+$/g, ""));
    }
  } catch {
    /* no file: no redirects */
  }
  return cache;
}

/** The new address of a page that moved, or undefined. */
export const redirectFor = (slug: string): string | undefined => load().get(slug.replace(/^\/+|\/+$/g, "").toLowerCase());
