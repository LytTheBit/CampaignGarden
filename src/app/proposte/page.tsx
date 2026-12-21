import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { hasDmMarker, restoreDmBlocks, splitDmBlocks } from "@/lib/content/dmBlocks";
import DiffView from "@/components/DiffView";
import NoteShell from "@/components/NoteShell";
import { getViewer } from "@/lib/auth/viewer";
import { getFileNote, getVault } from "@/lib/content/vault";
import { canUseDatabase, canWrite } from "@/lib/data/permissions";
import { createClient } from "@/lib/supabase/server";
import { valueToText } from "@/lib/properties/values";
import { typeOf } from "@/lib/properties/schema";
import ClearQuery from "@/components/ClearQuery";
import { approveRevision, rejectRevision } from "./actions";

export const metadata: Metadata = { title: "Proposte" };
export const dynamic = "force-dynamic";

interface Revision {
  id: string;
  note_path: string;
  title: string | null;
  folder: string | null;
  kind: "edit" | "new";
  body: string;
  file_hash: string | null;
  frontmatter: Record<string, unknown> | null;
  visibility: string;
  message: string;
  status: "pending" | "approved" | "rejected";
  review_note: string;
  created_at: string;
  author: { display_name: string } | null;
}

const STATUS_LABEL = { pending: "In attesa", approved: "Pubblicata", rejected: "Rifiutata" } as const;
const dateFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" });

export default async function ProposalsPage({ searchParams }: { searchParams: Promise<{ inviata?: string }> }) {
  const { inviata } = await searchParams;
  const viewer = await getViewer();
  if (viewer.role === "anonymous") redirect("/login?next=/proposte");
  if (!canWrite(viewer) || !canUseDatabase(viewer)) notFound();

  const vault = await getVault(viewer.role);
  const isMaster = viewer.role === "master";

  // Row-level security: a player gets only their own rows, the master gets everything.
  const supabase = await createClient();
  const { data } = await supabase
    .from("note_revisions")
    .select(
      "id, note_path, title, folder, kind, body, file_hash, frontmatter, visibility, message, status, review_note, created_at, author:profiles!author_id(display_name)",
    )
    .order("created_at", { ascending: false })
    .limit(100);
  const revisions = (data ?? []) as unknown as Revision[];
  const pending = revisions.filter((r) => r.status === "pending");
  const decided = revisions.filter((r) => r.status !== "pending").slice(0, 30);

  return (
    <NoteShell viewer={viewer} tree={vault.tree}>
      <h1 className="page-title">Proposte</h1>
      {inviata && (
        <>
          <p className="notice">Proposta inviata. Il Master la leggerà appena possibile.</p>
          <ClearQuery to="/proposte" />
        </>
      )}

      <h2 className="section-title">{isMaster ? "Da rivedere" : "In attesa"}</h2>
      {pending.length === 0 && <p>Nessuna proposta in attesa.</p>}

      {await Promise.all(
        pending.map(async (r) => {
          const file = await getFileNote(r.note_path);
          const effective = vault.notes.find((n) => n.path === r.note_path);
          // As the page will read once approved (DM boxes restored for the master).
          const shownBody = hasDmMarker(r.body) ? restoreDmBlocks(r.body, splitDmBlocks(effective?.body ?? file?.body ?? "").blocks) : r.body;
          const stale = r.kind === "edit" ? !file || file.fileHash !== r.file_hash : Boolean(file);
          return (
            <article key={r.id} className="proposal">
              <header>
                <h3>
                  {effective ? <Link href={effective.isHome ? "/" : effective.url}>{r.note_path}</Link> : r.note_path}
                </h3>
                <p className="proposal-meta">
                  {r.kind === "new" ? "Nuova pagina" : "Modifica"} · {r.author?.display_name ?? "?"} ·{" "}
                  {dateFormat.format(new Date(r.created_at))}
                </p>
              </header>
              {r.message && <p className="proposal-message">“{r.message}”</p>}

              {isMaster && (
                <>
                  {stale && (
                    <p className="notice notice-error">
                      {r.kind === "edit"
                        ? "La pagina è cambiata dopo questa proposta: non si può pubblicare. Chiedi di rifarla."
                        : "Esiste ormai una pagina con questo nome: la proposta non si può pubblicare."}
                    </p>
                  )}
                  {r.kind === "edit" && effective && r.title && r.title !== effective.title && (
                    <p className="prop-changes">
                      <strong>Titolo</strong>: <del>{effective.title}</del> → <ins>{r.title}</ins>
                    </p>
                  )}
                  {r.folder !== null && effective && (
                    <p className="prop-changes">
                      <strong>Cartella</strong>: <del>{(effective.location ?? effective.path).split("/").slice(0, -1).join("/") || "(radice)"}</del> → <ins>{r.folder || "(radice)"}</ins>
                    </p>
                  )}
                  {Object.keys(r.frontmatter ?? {}).length > 0 && (
                    <div className="prop-changes">
                      <strong>Proprietà</strong>
                      <ul>
                        {Object.entries(r.frontmatter ?? {})
                          .filter(([k]) => r.kind === "edit" || !["dg-publish", "visibility"].includes(k))
                          .map(([k, v]) => {
                            const type = typeOf(effective?.frontmatter ?? r.frontmatter ?? {})?.fields.find((f) => f.key === k)?.type;
                            const before = r.kind === "edit" ? valueToText(effective?.frontmatter[k], type) : "";
                            return (
                              <li key={k}>
                                {k === "Template" ? "Tipo" : k}: {before && <del>{before}</del>} {before && "→"} <ins>{valueToText(v, type) || "(vuoto)"}</ins>
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  )}
                  <details open>
                    <summary>{r.kind === "edit" ? "Differenze nel testo" : "Testo proposto"}</summary>
                    {r.kind === "edit" ? (
                      (effective?.body ?? file?.body ?? "") === shownBody ? (
                        <p className="hint">Il testo non è cambiato.</p>
                      ) : (
                        <DiffView oldText={effective?.body ?? file?.body ?? ""} newText={shownBody} />
                      )
                    ) : (
                      <pre className="diff">{shownBody}</pre>
                    )}
                  </details>
                  <div className="proposal-actions">
                    {!stale && (
                      <form action={approveRevision}>
                        <input type="hidden" name="id" value={r.id} />
                        {r.kind === "new" && (
                          <select name="visibility" defaultValue={r.visibility} aria-label="Chi la vede">
                            <option value="public">Tutti, anche ospiti</option>
                            <option value="players">Solo Giocatori e Master</option>
                            <option value="dm">Solo Master</option>
                          </select>
                        )}
                        <button type="submit" className="button button-small">
                          Pubblica
                        </button>
                      </form>
                    )}
                    <form action={rejectRevision}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="text" name="review_note" placeholder="Motivo (facoltativo)" maxLength={500} />
                      <button type="submit" className="button button-small button-secondary">
                        Rifiuta
                      </button>
                    </form>
                  </div>
                </>
              )}
            </article>
          );
        }),
      )}

      <h2 className="section-title">{isMaster ? "Storico" : "Le tue proposte passate"}</h2>
      {decided.length === 0 && <p>Ancora nulla.</p>}
      <ul className="proposal-history">
        {decided.map((r) => (
          <li key={r.id}>
            <span className={`badge badge-${r.status}`}>{STATUS_LABEL[r.status]}</span> {r.note_path}
            {isMaster && r.author && <> · {r.author.display_name}</>}
            {r.review_note && <em> — {r.review_note}</em>}
          </li>
        ))}
      </ul>
    </NoteShell>
  );
}
