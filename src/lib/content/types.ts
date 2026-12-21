export type Visibility = "dm" | "players" | "public";

export interface Note {
  /** Vault-relative path without extension, e.g. "Personaggi/PG/Mata Mata". */
  path: string;
  /** URL-safe path, e.g. "personaggi/pg/mata-mata". Empty string for the home note. */
  slug: string;
  url: string;
  title: string;
  frontmatter: Record<string, unknown>;
  body: string;
  tags: string[];
  aliases: string[];
  visibility: Visibility;
  isHome: boolean;
  /** Extra CSS classes for the article wrapper (e.g. "dg-cards"). */
  contentClasses: string[];
  /** Hash of the file body on disk; null for pages that only exist in the database. */
  fileHash: string | null;
  /** "file" = comes from content/, "db" = created through an approved proposal. */
  source: "file" | "db";
  /** True when an approved web edit replaces the file's body. */
  overridden: boolean;
  /** Earlier titles of a renamed page (old [[links]] and URLs keep working). */
  formerTitles?: string[];
  /** When the page was last changed (ISO date): the vault file's date, or the latest approved web edit. */
  updated?: string;
  /** Folder + title the page is shown at after a move (its `path` stays the stable id). */
  location?: string;
}

export interface TreeNode {
  name: string;
  path: string;
  note?: Note;
  /** Folder pages: the folder's index page, a child titled "(Folder name)". */
  indexNote?: Note;
  children: TreeNode[];
}

/**
 * Where notes come from. Today: a folder of .md files. In phase 2 a Supabase-backed
 * implementation replaces this without touching the rest of the reader.
 */
export interface NoteSource {
  listNotes(): Promise<Note[]>;
  /** Maps a lowercase image file name to its public URL path. */
  listImages(): Promise<Map<string, string>>;
}
