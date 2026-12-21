import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { normKey, templateName } from "@/lib/properties/schema";
import type { Visibility } from "./types";

interface Rules {
  default: Visibility;
  templates: Map<string, Visibility>;
  folders: [string, Visibility][];
}

const isVisibility = (v: unknown): v is Visibility => v === "dm" || v === "players" || v === "public";
let rules: Rules | undefined;

function loadRules(): Rules {
  if (rules) return rules;
  const out: Rules = { default: "public", templates: new Map(), folders: [] };
  try {
    const file = path.join(process.cwd(), "config", "visibility-rules.yaml");
    const doc = (yaml.load(fs.readFileSync(file, "utf8")) ?? {}) as Record<string, any>;
    if (isVisibility(doc.default)) out.default = doc.default;
    for (const [k, v] of Object.entries(doc.templates ?? {})) if (isVisibility(v)) out.templates.set(normKey(k), v);
    for (const [k, v] of Object.entries(doc.folders ?? {})) if (isVisibility(v)) out.folders.push([k.normalize("NFC").toLowerCase(), v]);
    out.folders.sort((a, b) => b[0].length - a[0].length); // longest prefix first
  } catch (err) {
    console.error("[visibility] could not read config/visibility-rules.yaml:", err);
  }
  const env = process.env.DEFAULT_VISIBILITY;
  if (isVisibility(env)) out.default = env;
  rules = out;
  return out;
}

/** explicit `visibility:` > Template rule > folder rule > default. */
export function resolveVisibility(frontmatter: Record<string, unknown>, notePath: string): Visibility {
  if (isVisibility(frontmatter.visibility)) return frontmatter.visibility;
  const r = loadRules();
  const tpl = templateName(frontmatter);
  const byTemplate = tpl ? r.templates.get(normKey(tpl)) : undefined;
  if (byTemplate) return byTemplate;
  const lower = notePath.normalize("NFC").toLowerCase();
  const byFolder = r.folders.find(([prefix]) => lower.startsWith(prefix));
  return byFolder ? byFolder[1] : r.default;
}

/**
 * Who reads a page that comes from the vault. Only a ticked `dg-publish` makes it visible to players and
 * visitors (then `resolveVisibility` applies: explicit `visibility:`, template, folder, default);
 * a note without it is on the site for the Master only.
 */
export function noteVisibility(frontmatter: Record<string, unknown>, notePath: string): Visibility {
  if (frontmatter["dg-publish"] !== true) return "dm";
  return resolveVisibility(frontmatter, notePath);
}
