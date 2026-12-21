import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Avatar from "@/components/Avatar";
import AvatarUploader from "@/components/AvatarUploader";
import NoteShell from "@/components/NoteShell";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { removeAvatar, saveAvatar, updateDisplayName } from "./actions";

export const metadata: Metadata = { title: "Il tuo profilo" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const viewer = await getViewer();
  if (viewer.devMode) notFound();
  if (!viewer.user) redirect("/login?next=/profilo");
  const vault = await getVault(viewer.role);

  return (
    <NoteShell viewer={viewer} tree={vault.tree}>
      <h1 className="page-title">Il tuo profilo</h1>

      <div className="profile-head">
        <Avatar name={viewer.user.displayName} path={viewer.user.avatarPath} role={viewer.role} size={112} />
        <div>
          <p className="profile-name">{viewer.user.displayName}</p>
          <p className="hint">
            {ROLE_LABELS[viewer.role]} · {viewer.user.email}
          </p>
          <p className="hint">Il cerchio attorno all&apos;immagine mostra il tuo ruolo: oro Master, argento Giocatori, bronzo Spettatori.</p>
        </div>
      </div>

      <h2 className="section-title">Immagine</h2>
      <AvatarUploader
        userId={viewer.user.id}
        hasAvatar={Boolean(viewer.user.avatarPath)}
        saveAvatar={saveAvatar}
        removeAvatar={removeAvatar}
      />

      <h2 className="section-title">Nome visibile</h2>
      <form action={updateDisplayName} className="profile-form">
        <input type="text" name="display_name" defaultValue={viewer.user.displayName} maxLength={60} required aria-label="Nome visibile" />
        <button type="submit" className="button button-small">
          Salva
        </button>
      </form>
    </NoteShell>
  );
}
