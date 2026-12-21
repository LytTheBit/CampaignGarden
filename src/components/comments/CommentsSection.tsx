import Avatar from "@/components/Avatar";
import { ROLE_LABELS, type Viewer } from "@/lib/auth/roles";
import type { Note } from "@/lib/content/types";
import { listComments } from "@/lib/data/comments";
import { canComment, canUseDatabase } from "@/lib/data/permissions";
import { addComment, deleteComment } from "./actions";

const dateFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" });

export default async function CommentsSection({ viewer, note }: { viewer: Viewer; note: Note }) {
  if (viewer.devMode) return null;

  if (!canUseDatabase(viewer)) {
    // Misconfiguration: only the master needs to hear about it.
    return viewer.role === "master" ? (
      <section className="comments">
        <p className="notice">Commenti non attivi: manca SUPABASE_SERVICE_ROLE_KEY nelle variabili d&apos;ambiente.</p>
      </section>
    ) : null;
  }

  const comments = await listComments(note.path);
  const writable = canComment(viewer);
  if (comments.length === 0 && !writable) return null;

  return (
    <section className="comments" aria-label="Commenti">
      <h2>Commenti{comments.length > 0 && ` (${comments.length})`}</h2>

      <ul className="comment-list">
        {comments.map((c) => (
          <li key={c.id} className="comment">
            <Avatar name={c.author_name} path={c.author_avatar} role={c.author_role} size={44} />
            <div className="comment-main">
              <header>
                <strong>{c.author_name}</strong>
                <span className="comment-role">{ROLE_LABELS[c.author_role]}</span>
                <time dateTime={c.created_at}>{dateFormat.format(new Date(c.created_at))}</time>
              </header>
              <p>{c.body}</p>
              {(viewer.role === "master" || viewer.user?.id === c.author_id) && (
                <form action={deleteComment}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="path" value={note.path} />
                  <button type="submit" className="link-button">
                    Elimina
                  </button>
                </form>
              )}
            </div>
          </li>
        ))}
      </ul>

      {writable && (
        <form action={addComment} className="comment-form">
          <input type="hidden" name="path" value={note.path} />
          <label>
            Aggiungi un commento
            <textarea name="body" rows={3} maxLength={4000} required />
          </label>
          <button type="submit" className="button">
            Pubblica
          </button>
        </form>
      )}
    </section>
  );
}
