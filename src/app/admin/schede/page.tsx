import type { Metadata } from "next";
import { notFound } from "next/navigation";
import NoteShell from "@/components/NoteShell";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { createClient } from "@/lib/supabase/server";
import { assignOwner, removeOwner } from "./actions";

export const metadata: Metadata = { title: "Schede PG" };
export const dynamic = "force-dynamic";

// Folders (";"-separated) whose pages can be assigned to players: characters and the players' own sheets.
const PG_PREFIXES = (process.env.PG_PATH_PREFIX ?? "Personaggi/PG/;Giocatori/").split(";").map((p) => p.trim()).filter(Boolean);

interface OwnerRow {
  note_path: string;
  user_id: string;
  profiles: { display_name: string } | null;
}

export default async function SheetsPage() {
  const viewer = await getViewer();
  if (viewer.role !== "master") notFound();
  const vault = await getVault(viewer.role);
  const sheets = vault.notes
    .filter((n) => n.source === "file" && PG_PREFIXES.some((p) => n.path.startsWith(p)))
    .sort((a, b) => a.path.localeCompare(b.path, "it"));

  let owners: OwnerRow[] = [];
  let players: { id: string; display_name: string }[] = [];
  if (!viewer.devMode) {
    const supabase = await createClient();
    const [o, p] = await Promise.all([
      supabase.from("note_owners").select("note_path, user_id, profiles(display_name)"),
      supabase.from("profiles").select("id, display_name").eq("role", "player").order("display_name"),
    ]);
    owners = (o.data ?? []) as unknown as OwnerRow[];
    players = p.data ?? [];
  }

  return (
    <NoteShell viewer={viewer} tree={vault.tree}>
      <h1 className="page-title">Schede PG</h1>
      {viewer.devMode ? (
        <p>In modalità locale (AUTH_DISABLED) non c&apos;è un database: l&apos;assegnazione delle schede richiede Supabase.</p>
      ) : (
        <>
          <p>
            Un giocatore modifica <strong>subito</strong> le schede che gli assegni qui. Sulle altre pagine può solo
            proporre modifiche. Le schede sono le note in {PG_PREFIXES.map((p, i) => (<span key={p}>{i > 0 && ", "}<code>{p}</code></span>))}; puoi assegnare solo Giocatori.
          </p>
          <div className="users-table">
            <table>
              <thead>
                <tr>
                  <th>Scheda</th>
                  <th>Proprietari</th>
                  <th>Aggiungi</th>
                </tr>
              </thead>
              <tbody>
                {sheets.map((s) => (
                  <tr key={s.path}>
                    <td>{s.title}</td>
                    <td>
                      {owners
                        .filter((o) => o.note_path === s.path)
                        .map((o) => (
                          <form key={o.user_id} action={removeOwner} className="role-form">
                            <input type="hidden" name="note_path" value={s.path} />
                            <input type="hidden" name="user_id" value={o.user_id} />
                            {o.profiles?.display_name ?? "?"}
                            <button type="submit" className="link-button" aria-label="Rimuovi proprietario">
                              ✕
                            </button>
                          </form>
                        ))}
                    </td>
                    <td>
                      <form action={assignOwner} className="role-form">
                        <input type="hidden" name="note_path" value={s.path} />
                        <select name="user_id" aria-label={`Assegna ${s.title} a`} required defaultValue="">
                          <option value="" disabled>
                            Scegli…
                          </option>
                          {players.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.display_name}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="button button-small">
                          Assegna
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sheets.length === 0 && <p>Nessuna nota trovata in questa cartella.</p>}
        </>
      )}
    </NoteShell>
  );
}
