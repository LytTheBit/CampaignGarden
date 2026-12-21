import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import yaml from "js-yaml";
import { fileFingerprint } from "./hash";
import imageIndex from "@/generated/image-index.json";
import { normalizeDates } from "@/lib/properties/values";
import { noteVisibility } from "./visibility";
import { pathToSlug } from "./slug";
import type { Note, NoteSource } from "./types";

const CONTENT_DIR = path.join(process.cwd(), "content");
const IMAGE_DIR = path.join(process.cwd(), "public", "img", "user");
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg|avif)$/i;

// Obsidian writes [[Page\|Alias]] inside frontmatter; "\|" is an invalid YAML escape,
// so it is stripped before parsing (same trick as the old Eleventy site).
const matterOptions = {
  engines: {
    yaml: {
      parse: (str: string) => (yaml.load(str.replace(/\\\|/g, "|")) ?? {}) as object,
      stringify: (obj: object) => yaml.dump(obj),
    },
  },
};

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" && value.trim()) return [value];
  return [];
}

function walk(dir: string, ext: RegExp): string[] {
  if (!fs.existsSync(dir)) return [];
  return (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => ext.test(f))
    .map((f) => f.split(path.sep).join("/"));
}

/** content/note-dates.json (written by npm run sync:vault): note path -> last change in the vault. */
function readNoteDates(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "note-dates.json"), "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

export const fsNoteSource: NoteSource = {
  async listNotes() {
    const notes: Note[] = [];
    const dates = readNoteDates();
    for (const file of walk(CONTENT_DIR, /\.md$/i)) {
      const raw = fs.readFileSync(path.join(CONTENT_DIR, file), "utf8");
      const parsed = matter(raw, matterOptions);
      const data = normalizeDates(parsed.data) as Record<string, unknown>;
      const content = parsed.content;

      // Every note of the vault is here (scripts/sync-vault.mjs skips the "(0)" folders). `dg-publish: true`
      // opens it to players and visitors; without it only the Master sees it (see noteVisibility).
      // Who may actually see it is decided per viewer (see lib/auth/roles.ts).
      // NFC so accents match whether the file system stored them composed (Windows) or decomposed (macOS).
      const notePath = file.normalize("NFC").replace(/\.md$/i, "");
      const visibility = noteVisibility(data, notePath);
      const tags = asStringArray(data.tags).map((t) => t.replace(/^#/, ""));
      // The home page: tagged gardenEntry (Digital Garden's rule), or marked dg-home.
      const isHome = tags.some((t) => t.toLowerCase() === "gardenentry") || data["dg-home"] === true;
      const slug = isHome ? "" : pathToSlug(notePath);

      notes.push({
        path: notePath,
        slug,
        url: "/" + slug,
        title: notePath.split("/").pop() as string,
        frontmatter: data,
        body: content,
        tags,
        aliases: asStringArray(data.aliases),
        visibility,
        isHome,
        // Obsidian's cssclasses (Digital Garden used to copy them into contentClasses / dg-content-classes).
        contentClasses: [...new Set([data.contentClasses, data["dg-content-classes"], data.cssclasses].flatMap((v) => asStringArray(v)).flatMap((c) => c.split(/[\s,]+/)).filter(Boolean))],
        fileHash: fileFingerprint(content, data),
        source: "file",
        overridden: false,
        updated: dates[notePath] ?? dates[notePath + ".md"],
      });
    }
    return notes;
  },

  async listImages() {
    const map = new Map<string, string>();
    // Production (Vercel) cannot list public/: use the list generated at build time (scripts/build-image-index.mjs).
    const files = imageIndex.files.length > 0 ? imageIndex.files : walk(IMAGE_DIR, IMAGE_EXT);
    for (const rel of files) {
      const name = rel.split("/").pop() as string;
      const key = name.normalize("NFC").toLowerCase();
      if (!map.has(key)) map.set(key, "/img/user/" + rel);
    }
    return map;
  },
};
