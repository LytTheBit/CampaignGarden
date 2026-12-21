import { cache } from "react";
import { createHash } from "node:crypto";
import GithubSlugger from "github-slugger";
import { canSee, type Role } from "@/lib/auth/roles";
import { loadOverrides, type Override } from "@/lib/data/overrides";
import { fsNoteSource } from "./fsSource";
import { typeOf } from "@/lib/properties/schema";
import { pathToSlug } from "./slug";
import { noteVisibility } from "./visibility";
import { splitDmBlocks } from "./dmBlocks";
import type { Note, TreeNode } from "./types";

/** Matches [[target#heading|alias]], also with the "\|" escape used inside tables. */
export const WIKILINK_RE = /(!?)\[\[([^\]|\\#]+?)(?:#([^\]|\\]+?))?(?:\\?\|([^\]]+?))?\]\]/g;

export interface Vault {
  /** The role this view was built for (hidden content is already filtered out). */
  role: Role;
  notes: Note[];
  bySlug: Map<string, Note>;
  home?: Note;
  images: Map<string, string>;
  backlinks: Map<string, Note[]>;
  tree: TreeNode;
  /** Resolves a wikilink target ("Folder/Page" or just "Page", alias allowed). */
  resolve(target: string): Note | undefined;
  /** URL slugs a renamed page used to have -> the page (for redirects). */
  byFormerSlug: Map<string, Note>;
}

/** Where a page is shown: its new folder + title after a move, otherwise its path. */
export const placeOf = (n: Note) => n.location ?? n.path;

const normalize = (s: string) =>
  s.normalize("NFC").trim().replace(/\.md$/i, "").replace(/\s+/g, " ").toLowerCase();

function buildTree(notes: Note[]): TreeNode {
  const root: TreeNode = { name: "", path: "", children: [] };
  for (const note of notes) {
    if (note.isHome) continue;
    const parts = placeOf(note).split("/");
    let cursor = root;
    parts.forEach((part, i) => {
      const pathSoFar = parts.slice(0, i + 1).join("/");
      const isLeaf = i === parts.length - 1;
      // Leaves show the page's current title (it can differ from the file name after a rename).
      const label = isLeaf ? note.title : part;
      let child = cursor.children.find((c) => c.path === pathSoFar && !!c.note === isLeaf);
      if (!child) {
        child = { name: label, path: pathSoFar, children: [] };
        cursor.children.push(child);
      }
      if (isLeaf) child.note = note;
      cursor = child;
    });
  }
  // A page titled "(Folder name)" inside that folder is the folder's index: the folder links to it.
  const foldIndexes = (n: TreeNode) => {
    n.children.forEach(foldIndexes);
    if (!n.name) return;
    // Any page whose whole title is in brackets, e.g. "(Mesi)", is the folder's index.
    const idx = n.children.find((c) => c.note && /^\([^()]+\)$/.test(c.name.trim()));
    if (idx?.note) {
      n.indexNote = idx.note;
      n.children = n.children.filter((c) => c !== idx);
    }
  };
  foldIndexes(root);

  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => {
      if (!!a.note !== !!b.note) return a.note ? 1 : -1; // folders first
      // Pages may set a numeric "Ordine" property to be listed in a chosen order (months, weekdays...).
      const oa = Number(a.note?.frontmatter?.Ordine), ob = Number(b.note?.frontmatter?.Ordine);
      if (a.note && b.note && Number.isFinite(oa) && Number.isFinite(ob) && oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, "it", { numeric: true });
    });
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}

function buildVault(notes: Note[], images: Map<string, string>, role: Role): Vault {
  const byPath = new Map<string, Note>();
  const byName = new Map<string, Note[]>();
  const byAlias = new Map<string, Note>();
  const bySlug = new Map<string, Note>();

  for (const n of notes) {
    byPath.set(normalize(n.path), n);
    if (n.location) byPath.set(normalize(n.location), n);
    const name = normalize(n.title);
    byName.set(name, [...(byName.get(name) ?? []), n]);
    n.aliases.forEach((a) => byAlias.set(normalize(a), n));
    bySlug.set(n.slug, n);
  }

  const resolve = (target: string): Note | undefined => {
    const key = normalize(target);
    const exact = byPath.get(key) ?? byAlias.get(key);
    if (exact) return exact;
    const byBase = byName.get(key.split("/").pop() as string);
    if (byBase?.length) {
      // Prefer a note whose path ends with the requested folder path.
      return byBase.find((n) => normalize(n.path).endsWith(key)) ?? byBase[0];
    }
    return undefined;
  };

  // Backlinks: scan body + frontmatter (Obsidian counts property links too).
  const backlinks = new Map<string, Note[]>();
  for (const source of notes) {
    const text = source.body + "\n" + JSON.stringify(source.frontmatter);
    const seen = new Set<string>();
    for (const m of text.matchAll(WIKILINK_RE)) {
      if (m[1] === "!") continue; // embeds are not backlinks
      const target = resolve(m[2]);
      if (!target || target.path === source.path || seen.has(target.path)) continue;
      seen.add(target.path);
      backlinks.set(target.path, [...(backlinks.get(target.path) ?? []), source]);
    }
  }

  const byFormerSlug = new Map<string, Note>();
  for (const n of notes) {
    // Every address the page used to have: its original path, and old titles in old/new folders.
    const dirs = [n.path.split("/").slice(0, -1), placeOf(n).split("/").slice(0, -1)];
    const titles = [...(n.formerTitles ?? []), n.path.split("/").pop() as string];
    for (const dir of dirs) {
      for (const t of titles) {
        const slug = pathToSlug([...dir, t].join("/"));
        if (slug !== n.slug && !bySlug.has(slug)) byFormerSlug.set(slug, n);
      }
    }
  }

  return { role, notes, bySlug, home: notes.find((n) => n.isHome), images, backlinks, tree: buildTree(notes), resolve, byFormerSlug };
}

/** Removes master-only properties (secrets) so they never reach players, guests, search or backlinks. */
export function redactNote(note: Note, role: Role): Note {
  if (role === "master") return note;
  // DM-only boxes are cut out of the text (see dmBlocks.ts); a marker line stays in their place.
  const { visible, blocks } = splitDmBlocks(note.body);
  if (blocks.length > 0) note = { ...note, body: visible };
  const hidden = typeOf(note.frontmatter)?.fields.filter((f) => f.masterOnly).map((f) => f.key) ?? [];
  if (hidden.length === 0) return note;
  const frontmatter = { ...note.frontmatter };
  hidden.forEach((k) => delete frontmatter[k]);
  const copy = frontmatter["dg-note-properties"];
  if (copy && typeof copy === "object" && !Array.isArray(copy)) {
    const rest = { ...(copy as Record<string, unknown>) };
    hidden.forEach((k) => delete rest[k]);
    frontmatter["dg-note-properties"] = rest;
  }
  return { ...note, frontmatter };
}

/**
 * Lays approved web edits over the files:
 *  - "edit": replaces the body, but only while the file is unchanged since the edit was made
 *    (otherwise the file, edited in Obsidian, wins and the overlay is ignored as stale);
 *  - "new": adds a page that has no file.
 */
/** Applies a rename and/or a move: new title, folder, slug and URL; old names stay as aliases. */
function retitle(note: Note, title: string | null, former: string[], folder: string | null, slugs: Set<string>): Note {
  if (note.isHome) return note;
  const original = note.path.split("/").pop() as string;
  const finalTitle = title ?? original;
  const dir = folder === null ? note.path.split("/").slice(0, -1) : folder.split("/").filter(Boolean);
  const place = [...dir, finalTitle].join("/");
  const slug = pathToSlug(place);
  if (slug !== note.slug && slugs.has(slug)) return note; // clashes with another page: ignore it
  const formerTitles = [...new Set([...former, original])].filter((t) => t !== finalTitle);
  slugs.delete(note.slug);
  slugs.add(slug);
  const moved = place !== note.path;
  // A file page has no explicit visibility: the rules of its new folder apply (e.g. Regolamento/).
  const visibility =
    moved && note.source === "file" && !["dm", "players", "public"].includes(String(note.frontmatter.visibility))
      ? noteVisibility(note.frontmatter, place)
      : note.visibility;
  return {
    ...note,
    title: finalTitle,
    slug,
    url: "/" + slug,
    location: moved ? place : undefined,
    visibility,
    aliases: [...new Set([...note.aliases, ...formerTitles])],
    formerTitles,
  };
}

export function applyOverrides(files: Note[], overrides: Override[]): Note[] {
  const out = new Map(files.map((n) => [n.path, n]));
  const slugs = new Set(files.map((n) => n.slug));

  for (const o of overrides) {
    const file = files.find((n) => n.path === o.note_path);
    if (o.kind === "edit") {
      if (!file || file.fileHash !== o.file_hash) continue;
      // Web-edited properties are a patch over the file's frontmatter.
      // Properties patched on the site (e.g. "Pubblica nota" sets dg-publish) can change who reads the page.
      const mergedFrontmatter = { ...file.frontmatter, ...o.frontmatter };
      const edited: Note = {
        ...file,
        body: o.body,
        frontmatter: mergedFrontmatter,
        visibility: noteVisibility(mergedFrontmatter, file.path),
        overridden: true,
        updated: o.updated ?? file.updated,
      };
      out.set(file.path, o.title || o.folder !== null ? retitle(edited, o.title, o.former_titles ?? [], o.folder, slugs) : edited);
    } else {
      const slug = pathToSlug(o.note_path);
      if (file || slugs.has(slug)) continue; // a real file with that name wins
      slugs.add(slug);
      const created: Note = {
        path: o.note_path,
        slug,
        url: "/" + slug,
        title: o.note_path.split("/").pop() as string,
        frontmatter: { "dg-publish": true, ...o.frontmatter, visibility: o.visibility },
        body: o.body,
        tags: [],
        aliases: Array.isArray(o.frontmatter.aliases) ? o.frontmatter.aliases.map(String) : [],
        visibility: o.visibility,
        isHome: false,
        contentClasses: [],
        fileHash: null,
        source: "db",
        overridden: false,
        updated: o.updated ?? undefined,
      };
      out.set(o.note_path, o.title || o.folder !== null ? retitle(created, o.title, o.former_titles ?? [], o.folder, slugs) : created);
    }
  }
  return [...out.values()];
}

// Files on disk: loaded once per server process (restart `next dev` after editing notes).
let base: Promise<{ notes: Note[]; images: Map<string, string> }> | undefined;
function loadBase() {
  base ??= Promise.all([fsNoteSource.listNotes(), fsNoteSource.listImages()]).then(([notes, images]) => ({
    notes,
    images,
  }));
  return base;
}

// Built vaults, by role + fingerprint of the approved edits: while nothing changes, the next
// request reuses the same vault (and the pages already rendered with it) instead of rebuilding.
const built = new Map<string, Vault>();
const MAX_BUILT = 12;

/**
 * The vault as one role sees it: files + approved web edits, then filtered by visibility so
 * tree, search, backlinks and link resolution never reveal hidden pages.
 * Rebuilt only when the approved edits change (they live in the database).
 */
export const getVault = cache(async (role: Role): Promise<Vault> => {
  const [files, overrides] = await Promise.all([loadBase(), loadOverrides()]);
  const key = role + ":" + createHash("sha1").update(JSON.stringify(overrides)).digest("hex");
  const hit = built.get(key);
  if (hit) return hit;
  const merged = applyOverrides(files.notes, overrides);
  const vault = buildVault(
    merged.filter((n) => canSee(role, n.visibility)).map((n) => redactNote(n, role)),
    files.images,
    role,
  );
  if (built.size >= MAX_BUILT) built.delete(built.keys().next().value as string);
  built.set(key, vault);
  return vault;
});

/** Every note regardless of visibility: only for server-side checks, never for display. */
export async function getAllNotes(): Promise<Note[]> {
  return (await getVault("master")).notes;
}

/** True if a note exists at this slug for anyone (used to send guests to the login). */
export async function noteExists(slug: string): Promise<boolean> {
  return (await getVault("master")).bySlug.has(slug);
}

/** The note as it exists on disk, ignoring web edits (used to check approvals against the file). */
export async function getFileNote(path: string): Promise<Note | undefined> {
  return (await loadBase()).notes.find((n) => n.path === path);
}

/** Same heading ids rehype-slug will generate (github-slugger, per document). */
export function extractToc(body: string): { depth: number; text: string; id: string }[] {
  const slugger = new GithubSlugger();
  const out: { depth: number; text: string; id: string }[] = [];
  let inFence = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = /^(#{2,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = m[2]
      .replace(WIKILINK_RE, (_, __, t: string, ___, alias?: string) => alias ?? t)
      .replace(/[*_`]/g, "");
    out.push({ depth: m[1].length, text, id: slugger.slug(text) });
  }
  return out;
}

export { GithubSlugger };
