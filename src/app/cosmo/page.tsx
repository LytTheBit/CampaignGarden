import type { Metadata } from "next";
import NoteShell from "@/components/NoteShell";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";

export const metadata: Metadata = { title: "Cosmo di Harret" };
export const dynamic = "force-dynamic";

export default async function CosmoPage() {
  const viewer = await getViewer();
  const vault = await getVault(viewer.role);
  return (
    <NoteShell viewer={viewer} tree={vault.tree} wide>
      <h1 className="page-title">Cosmo di Harret</h1>
      <p className="editor-help">
        Trascina per ruotare, usa la rotella (o pizzica) per avvicinarti, clicca un corpo celeste per aprire la sua pagina.
        Il pannello a sinistra mostra o nasconde i singoli Cieli.
      </p>
      <iframe className="cosmo-frame" src="/cosmo.html?fade=7" title="Cosmo di Harret, vista interattiva" />
    </NoteShell>
  );
}
