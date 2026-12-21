import type { Role } from "@/lib/auth/roles";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";

export interface CommentRow {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
  author_name: string;
  author_avatar: string | null;
  author_role: Role;
}

/** Called only after the page has verified the viewer may see the note. */
export async function listComments(notePath: string): Promise<CommentRow[]> {
  if (!isAdminConfigured) return [];
  try {
    const { data, error } = await createAdminClient()
      .from("comments")
      .select("id, body, created_at, author_id, author:profiles!author_id(display_name, avatar_path, role)")
      .eq("note_path", notePath)
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw error;
    return (data ?? []).map((r: Record<string, any>) => ({
      id: r.id,
      body: r.body,
      created_at: r.created_at,
      author_id: r.author_id,
      author_name: r.author?.display_name ?? "Viaggiatore",
      author_avatar: r.author?.avatar_path ?? null,
      author_role: (r.author?.role ?? "pending") as Role,
    }));
  } catch (err) {
    console.error("[comments] could not load:", err);
    return [];
  }
}
