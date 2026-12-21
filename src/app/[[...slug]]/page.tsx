import { redirectFor } from "@/lib/content/redirects";
import { displayTitle } from "@/lib/content/title";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import AutoInfobox from "@/components/AutoInfobox";
import CommentsSection from "@/components/comments/CommentsSection";
import NoteShell from "@/components/NoteShell";
import { noteImageUrl } from "@/lib/content/preview";
import { getViewer } from "@/lib/auth/viewer";
import { extractToc, getVault, noteExists } from "@/lib/content/vault";
import { getEditMode } from "@/lib/data/permissions";
import { renderNoteFull } from "@/lib/markdown/render";

type Params = { slug?: string[] };

// Pages depend on who is signed in, so they are rendered per request.
export const dynamic = "force-dynamic";

async function resolveNote(params: Promise<Params>) {
  const { slug = [] } = await params;
  const slugPath = slug.join("/");
  const viewer = await getViewer();
  const vault = await getVault(viewer.role);
  const note = slugPath ? vault.bySlug.get(slugPath) : vault.home;
  return { viewer, vault, note, slugPath };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { note } = await resolveNote(params);
  return note && !note.isHome ? { title: displayTitle(note.title) } : {};
}

export default async function NotePage({ params }: { params: Promise<Params> }) {
  const { viewer, vault, note, slugPath } = await resolveNote(params);

  if (!note) {
    // A renamed page: the old address leads to the new one.
    const renamed = vault.byFormerSlug.get(slugPath);
    if (renamed) redirect(renamed.url);
    // A page moved in the vault: config/redirects.yaml knows its new address.
    const moved = redirectFor(slugPath);
    if (moved && vault.bySlug.has(moved)) redirect("/" + moved);
    // Guests are sent to the login if the page exists but is not public.
    // Signed-in users get a plain 404 so hidden pages never reveal their existence.
    if (viewer.role === "anonymous" && (await noteExists(slugPath))) {
      redirect(`/login?next=${encodeURIComponent("/" + slugPath)}`);
    }
    notFound();
  }

  // Rendering and the edit-permission check run side by side.
  const [{ html, maps, pdfs }, editMode] = await Promise.all([renderNoteFull(note, vault), getEditMode(viewer, note)]);
  return (
    <NoteShell
      viewer={viewer}
      tree={vault.tree}
      note={note}
      html={html}
      maps={maps}
      pdfs={pdfs}
      toc={extractToc(note.body)}
      backlinks={vault.backlinks.get(note.path) ?? []}
      editMode={editMode}
      infobox={<AutoInfobox note={note} vault={vault} />}
      banner={note.contentClasses.includes("banner") ? noteImageUrl(note, vault) : null}
    >
      {/* Comments arrive a moment later: the page is shown without waiting for them. */}
      <Suspense fallback={<p className="comments-loading">Carico i commenti…</p>}>
        <CommentsSection viewer={viewer} note={note} />
      </Suspense>
    </NoteShell>
  );
}
