"use server";

import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/viewer";
import type { Visibility } from "@/lib/content/types";
import { buildNewPath } from "@/lib/content/paths";
import { pathToSlug } from "@/lib/content/slug";
import { getAllNotes, getFileNote, getVault } from "@/lib/content/vault";
import { stableStringify } from "@/lib/content/hash";
import { resolveVisibility } from "@/lib/content/visibility";
import { diffProps, readProps } from "@/lib/properties/form";
import { getNoteTypes, normKey, typeOf } from "@/lib/properties/schema";
import { canUseDatabase, canWrite, getEditMode } from "@/lib/data/permissions";
import { renderNote } from "@/lib/markdown/render";
import { OVERRIDES_TAG } from "@/lib/data/overrides";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { restoreDmBlocks, splitDmBlocks } from "@/lib/content/dmBlocks";

export interface ActionState {
  error?: string;
}

const MAX_BODY = 200_000;

function readBody(formData: FormData): string | { error: string } {
  const body = String(formData.get("body") ?? "").replace(/\r\n/g, "\n");
  if (!body.trim()) return { error: "Il testo non può essere vuoto." };
  if (body.length > MAX_BODY) return { error: "Il testo è troppo lungo." };
  return body;
}

const readMessage = (formData: FormData) => String(formData.get("message") ?? "").trim().slice(0, 500);

/** Edit of an existing page: live at once for master/owner, a proposal for everyone else. */
export async function saveNote(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await getViewer();
  if (!viewer.user || !canWrite(viewer) || !canUseDatabase(viewer)) return { error: "Non hai i permessi per modificare." };

  const body = readBody(formData);
  if (typeof body !== "string") return body;

  const path = String(formData.get("path") ?? "");
  const vault = await getVault(viewer.role); // only notes this viewer can see
  const note = vault.notes.find((n) => n.path === path);
  if (!note) return { error: "Pagina non trovata." };

  const mode = await getEditMode(viewer, note);
  if (!mode) return { error: "Non hai i permessi per modificare questa pagina." };

  // Properties: only what really changed. Compared with the unredacted note so that
  // master-only fields a player cannot see are never touched or lost.
  const isMaster = viewer.role === "master";
  const full = (await getAllNotes()).find((n) => n.path === note.path) ?? note;
  const patch = diffProps(full.frontmatter, readProps(formData, typeOf(note.frontmatter), isMaster), typeOf(note.frontmatter));

  // A page that only exists in the database stores its whole frontmatter; a file stores a patch over the
  // FILE's frontmatter. Only the latest approved edit is laid over the file, so that patch must carry the
  // properties changed by earlier edits too (not just what changed this time).
  const fileNote = note.source === "file" ? await getFileNote(note.path) : undefined;
  const nextProps = { ...full.frontmatter, ...patch };
  const frontmatter =
    note.source === "db"
      ? Object.fromEntries(Object.entries(nextProps).filter(([, v]) => v !== null && v !== undefined))
      : Object.fromEntries(
          Object.keys(nextProps)
            .filter((k) => stableStringify(nextProps[k]) !== stableStringify(fileNote?.frontmatter[k]))
            .map((k) => [k, nextProps[k]]),
        );

  // Rename: the page keeps its path (its stable id); the title, URL and links follow the new name.
  const originalDir = note.path.split("/").slice(0, -1);
  const currentDir = (note.location ?? note.path).split("/").slice(0, -1);
  const original = note.path.split("/").pop() as string;
  let title = note.title;
  let dir = currentDir;
  if (!note.isHome && formData.has("title")) {
    const rawFolder = String(formData.get("folder") ?? currentDir.join("/")).trim();
    const rawTitle = String(formData.get("title") ?? "");
    // Folder and title are checked together, like for a new page (depth, reserved names, characters).
    const folderChanged = rawFolder !== currentDir.join("/");
    // Unchanged folder: only the title is checked ("x" stands in for the folder so a title is never judged as a root name).
    const built = buildNewPath(folderChanged ? rawFolder : currentDir.length ? "x" : "", rawTitle);
    if ("error" in built) return { error: built.error };
    const parts = built.path.split("/");
    title = parts[parts.length - 1];
    if (folderChanged) dir = parts.slice(0, -1);
  }
  const renamed = title !== note.title;
  const moved = dir.join("/") !== currentDir.join("/");
  if (moved && mode === "direct" && !isMaster) return { error: "Solo il Master può spostare una pagina: invia una proposta." };
  const newSlug = pathToSlug([...dir, title].join("/"));
  if ((renamed || moved) && (await getAllNotes()).some((n) => n.path !== note.path && n.slug === newSlug)) {
    return { error: "Esiste già una pagina con questo titolo in quella cartella. Scegli un altro titolo o un'altra cartella." };
  }
  const formerTitles = renamed ? [...new Set([...(note.formerTitles ?? []), note.title])].filter((t) => t !== title) : (note.formerTitles ?? []);
  if (body === note.body && Object.keys(patch).length === 0 && !renamed && !moved) return { error: "Non hai cambiato nulla." };

  // Non-masters edited a copy without the DM boxes: for a direct save put them back (a proposal is
  // restored when the master approves it, so the boxes never sit in rows the author can read).
  const storedBody = !isMaster && mode === "direct" ? restoreDmBlocks(body, splitDmBlocks(full.body).blocks) : body;

  const now = new Date().toISOString();
  const supabase = await createClient();
  const { data: inserted, error } = await supabase
    .from("note_revisions")
    .insert({
    note_path: note.path,
    title: title === original ? null : title,
    folder: dir.join("/") === originalDir.join("/") ? null : dir.join("/"),
    former_titles: formerTitles.slice(-30),
    kind: note.source === "db" ? "new" : "edit",
    body: storedBody,
    file_hash: note.fileHash,
    visibility: note.visibility,
    frontmatter,
    message: readMessage(formData),
    author_id: viewer.user.id,
    status: mode === "direct" ? "approved" : "pending",
    reviewed_by: mode === "direct" ? viewer.user.id : null,
    reviewed_at: mode === "direct" ? now : null,
    })
    .select("id")
    .single();
  if (error || !inserted) return { error: "Salvataggio non riuscito. Riprova." };

  // The file's text as it was at this moment, for npm run pull:edits (conflict detection). It may contain
  // DM boxes, so it lives in its own table that only the service role can read. Best effort: a failure
  // here must never lose the edit.
  if (fileNote && isAdminConfigured) {
    const { error: baseError } = await createAdminClient()
      .from("note_revision_bases")
      .insert({ revision_id: inserted.id, body: fileNote.body });
    if (baseError) console.error("[saveNote] could not store the base text:", baseError.message);
  }

  // A direct edit is live now: drop the cached list of approved edits so every page sees it.
  if (mode === "direct") revalidateTag(OVERRIDES_TAG);
  redirect(mode === "direct" ? (note.isHome ? "/" : "/" + newSlug) : "/proposte?inviata=1");
}

/** A page that does not exist yet: live at once for the master, a proposal for players. */
export async function createPage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await getViewer();
  if (!viewer.user || !canWrite(viewer) || !canUseDatabase(viewer)) return { error: "Non hai i permessi per creare pagine." };

  const body = readBody(formData);
  if (typeof body !== "string") return body;

  const built = buildNewPath(String(formData.get("folder") ?? ""), String(formData.get("title") ?? ""));
  if ("error" in built) return { error: built.error };

  // Check against every page (also hidden ones) without revealing which one clashes.
  const slug = pathToSlug(built.path);
  if ((await getAllNotes()).some((n) => n.path === built.path || n.slug === slug)) {
    return { error: "Esiste già una pagina con questo nome. Scegli un altro titolo." };
  }

  const direct = viewer.role === "master";
  const type = getNoteTypes().get(normKey(String(formData.get("template") ?? "")));
  const props = Object.fromEntries(
    Object.entries(readProps(formData, type, direct)).filter(
      ([, v]) => v !== null && v !== false && !(Array.isArray(v) && v.length === 0),
    ),
  );
  const frontmatter: Record<string, unknown> = type ? { Template: `[[${type.name}]]`, ...props } : {};

  // Visibility: the master may choose; otherwise (and for "auto") the rules in
  // config/visibility-rules.yaml decide, e.g. pages about real people stay players-only.
  const requested = String(formData.get("visibility") ?? "auto");
  const visibility: Visibility =
    direct && (requested === "public" || requested === "players" || requested === "dm")
      ? requested
      : resolveVisibility(frontmatter, built.path);

  const now = new Date().toISOString();
  const supabase = await createClient();
  const { error } = await supabase.from("note_revisions").insert({
    note_path: built.path,
    kind: "new",
    body: restoreDmBlocks(body, []), // markers mean nothing on a new page
    file_hash: null,
    visibility,
    frontmatter,
    message: readMessage(formData),
    author_id: viewer.user.id,
    status: direct ? "approved" : "pending",
    reviewed_by: direct ? viewer.user.id : null,
    reviewed_at: direct ? now : null,
  });
  if (error) return { error: "Salvataggio non riuscito. Riprova." };

  if (direct) revalidateTag(OVERRIDES_TAG);
  redirect(direct ? "/" + slug : "/proposte?inviata=1");
}

/** Server-side Markdown preview, so the browser never renders unsanitised text. */
export async function previewMarkdown(body: string, path: string): Promise<string> {
  const viewer = await getViewer();
  if (!canWrite(viewer) || body.length > MAX_BODY) return "";

  const vault = await getVault(viewer.role);
  const existing = vault.notes.find((n) => n.path === path);
  const note = existing
    ? { ...existing, body }
    : {
        path: "",
        slug: "",
        url: "/",
        title: "",
        frontmatter: {},
        body,
        tags: [],
        aliases: [],
        visibility: "players" as const,
        isHome: false,
        contentClasses: [],
        fileHash: null,
        source: "db" as const,
        overridden: false,
      };
  return renderNote(note, vault);
}

/**
 * Deletes a page that exists only on the site (created with "Nuova pagina"): all its versions,
 * comments and owners. Master only. A page that is a file of the vault is deleted in the vault
 * instead (then `npm run pubblica`), so this refuses to touch it.
 */
export async function deletePage(path: string): Promise<ActionState> {
  const viewer = await getViewer();
  if (viewer.role !== "master") return { error: "Solo il Master può eliminare le pagine." };
  if (!isAdminConfigured) return { error: "Database non configurato." };
  if (await getFileNote(path)) {
    return { error: "Questa pagina è un file del vault: eliminala in Obsidian e poi lancia «npm run pubblica»." };
  }
  const db = createAdminClient();
  // versions (their comparison texts go with them), then comments and owners
  const revisions = await db.from("note_revisions").delete().eq("note_path", path);
  if (revisions.error) return { error: "Eliminazione non riuscita. Riprova." };
  await db.from("comments").delete().eq("note_path", path);
  await db.from("note_owners").delete().eq("note_path", path);
  revalidateTag(OVERRIDES_TAG);
  redirect("/");
}
