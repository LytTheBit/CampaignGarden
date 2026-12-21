import type { Visibility } from "@/lib/content/types";

/**
 * master    – sees and edits everything
 * player    – sees pages about real people too, comments, proposes edits, edits own characters
 * spectator – has an account: reads the world and comments, no real-people pages, no edits
 * pending   – signed up, waiting for approval: like a guest
 * anonymous – guest ("ospite"): reads the world, cannot comment
 */
export type Role = "master" | "player" | "spectator" | "pending" | "anonymous";

export const ASSIGNABLE_ROLES = ["pending", "spectator", "player", "master"] as const;

export const ROLE_LABELS: Record<Role, string> = {
  master: "Master",
  player: "Giocatore",
  spectator: "Spettatore",
  pending: "In attesa",
  anonymous: "Ospite",
};

/**
 * public  -> everyone, guests included
 * players -> players and the master (pages about real people)
 * dm      -> the master only
 */
export function canSee(role: Role, visibility: Visibility): boolean {
  if (role === "master") return true;
  if (visibility === "public") return true;
  if (visibility === "players") return role === "player";
  return false; // "dm"
}

/** Spectators with an account may comment; guests and pending accounts may not. */
export const canComment = (role: Role): boolean =>
  role === "spectator" || role === "player" || role === "master";

export interface Viewer {
  role: Role;
  user: { id: string; email: string | null; displayName: string; avatarPath: string | null } | null;
  /** True when AUTH_DISABLED=true (local development only). */
  devMode: boolean;
}
