import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { displayTitle } from "@/lib/content/title";
import { noteImageUrl } from "@/lib/content/preview";
import { descriptionPreview } from "./description";
import { templateName, normKey } from "@/lib/properties/schema";
import type { Note } from "@/lib/content/types";
import type { Vault } from "@/lib/content/vault";

export interface RevealCategory {
  id: string;
  label: string;
  icon: string;
  templates: string[];
}

export interface RevealCampaign {
  id: string;
  label: string;
}

export interface RevealItem {
  path: string;
  title: string;
  category: string;
  /** Url path of the picture (own image, else the placeholder of the type). */
  image: string;
  /** True when the page already has a picture of its own. */
  ownImage: boolean;
  /** True when everybody can read the page; false = only the Master (the link would not open). */
  published: boolean;
  /** Campaigns (paths of the campaign pages) this page appears in. */
  campaigns: string[];
  /** Plain-text preview of the base text ("" when the page has none). */
  description: string;
}

interface RevealConfig {
  categories: RevealCategory[];
  campaignSources: string[];
}

let cached: RevealConfig | undefined;

function loadConfig(): RevealConfig {
  if (cached) return cached;
  let doc: Record<string, unknown> = {};
  try {
    doc = (yaml.load(fs.readFileSync(path.join(process.cwd(), "config", "reveal.yaml"), "utf8")) ?? {}) as Record<string, unknown>;
  } catch (err) {
    console.error("[reveal] could not read config/reveal.yaml:", err);
  }
  const categories: RevealCategory[] = [];
  for (const raw of Array.isArray(doc.categories) ? doc.categories : []) {
    const c = raw as Record<string, unknown>;
    if (typeof c.id !== "string" || typeof c.label !== "string" || !Array.isArray(c.templates)) continue;
    categories.push({
      id: c.id,
      label: c.label,
      icon: typeof c.icon === "string" ? c.icon : "folder",
      templates: c.templates.map(String),
    });
  }
  const campaignSources = Array.isArray(doc.campaignSources) ? doc.campaignSources.map((t) => normKey(String(t))) : [];
  cached = { categories, campaignSources };
  return cached;
}

/** config/reveal.yaml categories, read once per server process. */
export const getRevealCategories = (): RevealCategory[] => loadConfig().categories;

/** The category a page belongs to (by its Template), or undefined when it is not revealable. */
export function categoryOf(note: Note): RevealCategory | undefined {
  // Real people, rulebooks... never leave the site's player area.
  if (note.isHome || note.visibility === "players") return undefined;
  const tpl = templateName(note.frontmatter);
  if (!tpl) return undefined;
  const key = normKey(tpl);
  return getRevealCategories().find((c) => c.templates.some((t) => normKey(t) === key));
}

const wikiTargets = (value: unknown): string[] => {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === "string") for (const m of v.matchAll(/\[\[([^\]|#\\]+)/g)) out.push(m[1].trim());
  };
  walk(value);
  return out;
};

const isTemplate = (note: Note, name: string) => {
  const tpl = templateName(note.frontmatter);
  return Boolean(tpl) && normKey(tpl as string) === normKey(name);
};

/** The campaigns of the world: every page of type Campagna (the index "(Name)" included). */
export function buildRevealCampaigns(vault: Vault): RevealCampaign[] {
  return vault.notes
    .filter((n) => isTemplate(n, "Campagna"))
    .map((n) => ({ id: n.path, label: displayTitle(n.title) }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
}

/** Every page the DM can reveal, sorted by title. `vault` must be the Master's view. */
export function buildRevealItems(vault: Vault): RevealItem[] {
  const campaignIds = new Set(buildRevealCampaigns(vault).map((c) => c.id));
  const sources = loadConfig().campaignSources;

  // Campaigns a page belongs to by its own `Campagna` / `Campagne` property.
  const own = (note: Note): string[] => {
    const ids = new Set<string>();
    for (const target of wikiTargets([note.frontmatter.Campagna, note.frontmatter.Campagne])) {
      const hit = vault.resolve(target);
      if (hit && campaignIds.has(hit.path)) ids.add(hit.path);
    }
    return [...ids];
  };
  // Sessions and quests: whatever they link to "appeared" in their campaign.
  const sourceCampaigns = new Map<string, string[]>();
  for (const note of vault.notes) {
    const tpl = templateName(note.frontmatter);
    if (tpl && sources.includes(normKey(tpl))) {
      const ids = own(note);
      if (ids.length) sourceCampaigns.set(note.path, ids);
    }
  }

  const items: RevealItem[] = [];
  for (const note of vault.notes) {
    const category = categoryOf(note);
    if (!category) continue;
    const campaigns = new Set(own(note));
    for (const from of vault.backlinks.get(note.path) ?? []) for (const id of sourceCampaigns.get(from.path) ?? []) campaigns.add(id);
    const ownImage = noteImageUrl(note, vault, false);
    items.push({
      path: note.path,
      title: displayTitle(note.title),
      category: category.id,
      image: ownImage ?? noteImageUrl(note, vault, true) ?? "",
      ownImage: Boolean(ownImage),
      published: note.visibility === "public",
      campaigns: [...campaigns],
      description: descriptionPreview(note),
    });
  }
  return items.sort((a, b) => a.title.localeCompare(b.title, "it", { numeric: true }));
}
