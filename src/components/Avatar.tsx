import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { avatarUrl } from "@/lib/avatar";

interface Props {
  name: string;
  path?: string | null;
  role: Role;
  size?: number;
}

/** Round avatar with a ring that shows the role: gold master, silver player, bronze spectator. */
export default function Avatar({ name, path, role, size = 40 }: Props) {
  const url = avatarUrl(path);
  return (
    <span
      className={`avatar avatar-${role}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      title={ROLE_LABELS[role]}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" width={size} height={size} loading="lazy" />
      ) : (
        <span className="avatar-initial" aria-hidden="true">
          {name.trim().charAt(0).toUpperCase() || "?"}
        </span>
      )}
    </span>
  );
}
