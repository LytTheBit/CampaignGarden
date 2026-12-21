import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import NoteEditor from "@/components/NoteEditor";
import NoteShell from "@/components/NoteShell";
import PropertiesForm from "@/components/PropertiesForm";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { canUseDatabase, canWrite } from "@/lib/data/permissions";
import { noteOptions, typeViews } from "@/lib/properties/form";
import { createPage, previewMarkdown } from "../modifica/actions";

export const metadata: Metadata = { title: "Nuova pagina" };
export const dynamic = "force-dynamic";

export default async function NewPagePage() {
  const viewer = await getViewer();
  if (viewer.role === "anonymous") redirect("/login?next=/nuova-pagina");
  if (!canWrite(viewer) || !canUseDatabase(viewer)) notFound();

  const vault = await getVault(viewer.role);
  const folders = [...new Set(vault.notes.map((n) => (n.location ?? n.path).split("/").slice(0, -1).join("/")).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, "it"),
  );
  const direct = viewer.role === "master";

  return (
    <NoteShell viewer={viewer} tree={vault.tree}>
      <h1 className="page-title">{direct ? "Nuova pagina" : "Proponi una nuova pagina"}</h1>
      <p className="editor-help">
        {direct ? "La pagina sarà visibile subito." : "Il Master la leggerà prima di pubblicarla."}{" "}
      </p>
      <NoteEditor action={createPage} preview={previewMarkdown} path="" initialBody="" mode={direct ? "direct" : "propose"} userId={viewer.user!.id} isMaster={viewer.role === "master"} cancelHref="/">
        <div className="editor-fields">
          <label>
            Titolo
            <input type="text" name="title" maxLength={100} required />
          </label>
          <label>
            Cartella
            <input type="text" name="folder" list="folders" maxLength={300} placeholder="Es. Lore/Tempo" />
            <datalist id="folders">
              {folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </label>
          {direct && (
            <label>
              Chi la vede
              <select name="visibility" defaultValue="auto">
                <option value="auto">Automatico (secondo le regole)</option>
                <option value="public">Tutti, anche ospiti</option>
                <option value="players">Solo Giocatori e Master</option>
                <option value="dm">Solo Master</option>
              </select>
            </label>
          )}
        </div>
        <PropertiesForm types={typeViews(direct)} noteOptions={noteOptions(vault.notes)} />
      </NoteEditor>
    </NoteShell>
  );
}
