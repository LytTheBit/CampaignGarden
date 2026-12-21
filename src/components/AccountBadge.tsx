import Link from "next/link";
import Avatar from "./Avatar";
import { ROLE_LABELS, type Viewer } from "@/lib/auth/roles";
import { signOut } from "@/app/login/actions";

export default function AccountBadge({ viewer }: { viewer: Viewer }) {
  if (viewer.devMode) {
    return (
      <div className="account">
        <p className="account-name">Modalità locale</p>
        <p className="account-role">Stai vedendo il sito come: {ROLE_LABELS[viewer.role]}</p>
      </div>
    );
  }

  if (!viewer.user) {
    return (
      <div className="account">
        <Link href="/login" className="button">
          Accedi
        </Link>
      </div>
    );
  }

  const canWrite = viewer.role === "player" || viewer.role === "master";
  return (
    <div className="account">
      <div className="account-head">
        <Avatar name={viewer.user.displayName} path={viewer.user.avatarPath} role={viewer.role} size={48} />
        <div>
          <p className="account-name">{viewer.user.displayName}</p>
          <p className="account-role">{ROLE_LABELS[viewer.role]}</p>
        </div>
      </div>
      <ul className="account-links">
        <li>
          <Link href="/profilo">Profilo</Link>
        </li>
        {canWrite && (
          <>
            <li>
              <Link href="/nuova-pagina">Nuova pagina</Link>
            </li>
            <li>
              <Link href="/proposte">Proposte</Link>
            </li>
          </>
        )}
        {viewer.role === "master" && (
          <>
            <li>
              <Link href="/admin/users">Utenti</Link>
            </li>
            <li>
              <Link href="/admin/schede">Schede PG</Link>
            </li>
            <li>
              <Link href="/admin/mappe">Mappe</Link>
            </li>
            <li>
              <Link href="/admin/rivelazioni">Rivelazioni</Link>
            </li>
          </>
        )}
      </ul>
      <form action={signOut}>
        <button type="submit" className="link-button">
          Esci
        </button>
      </form>
    </div>
  );
}
