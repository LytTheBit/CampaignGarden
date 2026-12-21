import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
import NoteShell from "@/components/NoteShell";
import { ASSIGNABLE_ROLES, ROLE_LABELS } from "@/lib/auth/roles";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { createClient } from "@/lib/supabase/server";
import { setRole } from "./actions";

export const metadata: Metadata = { title: "Utenti" };
export const dynamic = "force-dynamic";

interface ProfileRow {
  id: string;
  email: string | null;
  display_name: string;
  avatar_path: string | null;
  role: (typeof ASSIGNABLE_ROLES)[number];
  created_at: string;
}

export default async function UsersPage() {
  const viewer = await getViewer();
  if (viewer.role !== "master") notFound();
  const vault = await getVault(viewer.role);

  let rows: ProfileRow[] = [];
  if (!viewer.devMode) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, email, display_name, avatar_path, role, created_at")
      .order("created_at", { ascending: false });
    rows = (data ?? []) as ProfileRow[];
  }

  return (
    <NoteShell viewer={viewer} tree={vault.tree}>
      <h1 className="page-title">Utenti</h1>
      {viewer.devMode ? (
        <p>In modalità locale (AUTH_DISABLED) non c&apos;è nessun database utenti da gestire.</p>
      ) : (
        <>
          <p>
            I nuovi account partono come <strong>{ROLE_LABELS.pending}</strong>, cioè come un ospite. Promuovili a
            Spettatore (può commentare) o a Giocatore (vede anche le pagine delle persone e può proporre modifiche).
          </p>
          <div className="users-table">
            <table>
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Email</th>
                  <th>Ruolo</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <span className="user-cell">
                        <Avatar name={u.display_name} path={u.avatar_path} role={u.role} size={36} />
                        {u.display_name}
                      </span>
                    </td>
                    <td>{u.email}</td>
                    <td>
                      {u.id === viewer.user?.id ? (
                        <em>{ROLE_LABELS.master} (tu)</em>
                      ) : (
                        <form action={setRole} className="role-form">
                          <input type="hidden" name="id" value={u.id} />
                          <select name="role" defaultValue={u.role} aria-label={`Ruolo di ${u.display_name}`}>
                            {ASSIGNABLE_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className="button button-small">
                            Salva
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </NoteShell>
  );
}
