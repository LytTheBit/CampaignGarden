import { hasDmMarker } from "@/lib/content/dmBlocks";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import NoteEditor from "@/components/NoteEditor";
import NoteShell from "@/components/NoteShell";
import PropertiesForm from "@/components/PropertiesForm";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { getEditMode } from "@/lib/data/permissions";
import { editableFields, initialFormValues, noteOptions } from "@/lib/properties/form";
import { typeOf } from "@/lib/properties/schema";
import { previewMarkdown, saveNote } from "../actions";

export const metadata: Metadata = { title: "Modifica" };
export const dynamic = "force-dynamic";

export default async function EditPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params;
  const slugPath = slug.join("/");
  const viewer = await getViewer();
  if (viewer.role === "anonymous") redirect(`/login?next=${encodeURIComponent("/modifica/" + slugPath)}`);

  const vault = await getVault(viewer.role);
  const note = slugPath ? vault.bySlug.get(slugPath) : vault.home;
  if (!note) notFound();

  const mode = await getEditMode(viewer, note);
  if (!mode) notFound();

  const fields = editableFields(typeOf(note.frontmatter), viewer.role === "master");
  const folders = [...new Set(vault.notes.map((n) => (n.location ?? n.path).split("/").slice(0, -1).join("/")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "it"));

  return (
    <NoteShell viewer={viewer} tree={vault.tree}>
      <p className="crumbs">{(note.location ?? note.path).split("/").slice(0, -1).join(" › ")}</p>
      <h1 className="page-title">
        {mode === "direct" ? "Modifica" : "Proponi una modifica"}: {note.title}
      </h1>
      <p className="editor-help">
        {mode === "direct"
          ? "Le modifiche saranno visibili subito."
          : "Il Master leggerà la tua proposta prima di pubblicarla. Puoi seguirne lo stato in “Proposte”."}{" "}
        Scrivi in Markdown, come in Obsidian: <code>[[Pagina]]</code> per i link, <code>## Titolo</code> per le sezioni.
        Le proprietà della pagina si cambiano nel modulo qui sotto; tag e visibilità si gestiscono in Obsidian.{" "}
      </p>
      {hasDmMarker(note.body) && (
        <p className="notice">Le righe <code>%%DM#1%%</code> sono riquadri riservati al DM: non si vedono e non si possono modificare. Lasciale dove sono.</p>
      )}
      <NoteEditor action={saveNote} preview={previewMarkdown} path={note.path} initialBody={note.body} mode={mode} userId={viewer.user!.id} isMaster={viewer.role === "master"} cancelHref={note.isHome ? "/" : note.url}>
        {!note.isHome && (
          <div className="editor-fields">
            <label>
              Titolo
              <input type="text" name="title" defaultValue={note.title} maxLength={100} required />
              <span className="hint">Se lo cambi, i link nelle altre pagine continuano a funzionare e mostrano il nuovo nome.</span>
            </label>
            <label>
              Cartella
              <input type="text" name="folder" list="folders" defaultValue={(note.location ?? note.path).split("/").slice(0, -1).join("/")} maxLength={300} />
              <datalist id="folders">
                {folders.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
              <span className="hint">Per spostare la pagina scrivi un&apos;altra cartella (vuota = radice). Link e indirizzi vecchi continuano a funzionare.</span>
            </label>
          </div>
        )}
        <PropertiesForm
          fields={fields.map((f) => ({ key: f.key, type: f.type }))}
          initial={initialFormValues(note.frontmatter, fields)}
          noteOptions={noteOptions(vault.notes)}
        />
      </NoteEditor>
    </NoteShell>
  );
}
