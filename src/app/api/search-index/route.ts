import { displayTitle } from "@/lib/content/title";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";

// Per viewer: the index only contains notes that role is allowed to read.
export const dynamic = "force-dynamic";

/** Plain-text version of a note body, good enough for full-text search. */
function toPlainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[\[([^\]|\\#]+)(?:#[^\]|\\]+)?(?:\\?\|([^\]]+))?\]\]/g, (_, t: string, a?: string) => a ?? t)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[>#*_`|~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function GET() {
  const viewer = await getViewer();
  const vault = await getVault(viewer.role);
  return NextResponse.json(
    vault.notes.map((n) => ({
      id: n.path,
      title: displayTitle(n.title),
      path: n.path,
      url: n.url,
      text: toPlainText(n.body).slice(0, 4000),
    })),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
