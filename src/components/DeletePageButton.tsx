"use client";

import { useState, useTransition } from "react";
import { deletePage } from "@/app/modifica/actions";

/** "Elimina pagina" for the Master, on pages that exist only on the site. Asks before deleting. */
export default function DeletePageButton({ path, title }: { path: string; title: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        className="button button-small button-danger"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Eliminare «${title}» per sempre?\nSaranno cancellati anche i commenti e le versioni di questa pagina.`)) return;
          setError(null);
          start(async () => {
            const r = await deletePage(path);
            if (r?.error) setError(r.error);
          });
        }}
      >
        {pending ? "Elimino…" : "Elimina pagina"}
      </button>
      {error && <span className="form-error"> {error}</span>}
    </>
  );
}
