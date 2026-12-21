import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MapEditor from "@/components/admin/map-editor/MapEditor";
import NoteShell from "@/components/NoteShell";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { noteOptions } from "@/lib/properties/form";

export const metadata: Metadata = { title: "Editor delle mappe" };
export const dynamic = "force-dynamic";

export default async function MapEditorPage() {
  const viewer = await getViewer();
  if (viewer.role !== "master") notFound();
  const vault = await getVault(viewer.role);

  const images = [...vault.images.values()]
    .map((url) => {
      let name = url.split("/").pop() ?? url;
      try { name = decodeURIComponent(name); } catch { /* keep */ }
      // The viewer finds a layer by file name, so the editor offers each name once.
      return { name, url: url.split("/").map(encodeURIComponent).join("/") };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "it", { numeric: true }));

  return (
    <NoteShell viewer={viewer} tree={vault.tree} wide>
      <h1 className="page-title">Editor delle mappe</h1>
      <MapEditor images={images} notes={noteOptions(vault.notes)} />
    </NoteShell>
  );
}
