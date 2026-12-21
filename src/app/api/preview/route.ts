import { displayTitle } from "@/lib/content/title";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { noteExcerpt, noteImageUrl } from "@/lib/content/preview";
import { typeOf } from "@/lib/properties/schema";

// Per viewer: a page the role cannot read answers "not found", like the page itself.
export const dynamic = "force-dynamic";

/** GET /api/preview?u=/personaggi/pg/mata-mata -> { title, excerpt, image, type } for link previews. */
export async function GET(request: Request) {
  const u = new URL(request.url).searchParams.get("u") ?? "";
  const slug = decodeURIComponent(u.split("#")[0].split("?")[0]).replace(/^\/+|\/+$/g, "");
  const viewer = await getViewer();
  const vault = await getVault(viewer.role);
  const note = slug === "" ? vault.home : vault.bySlug.get(slug) ?? vault.byFormerSlug.get(slug);
  if (!note) return NextResponse.json(null, { status: 404 });
  return NextResponse.json(
    {
      title: displayTitle(note.title),
      excerpt: noteExcerpt(note),
      image: noteImageUrl(note, vault, true),
      type: typeOf(note.frontmatter)?.label ?? null,
    },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
