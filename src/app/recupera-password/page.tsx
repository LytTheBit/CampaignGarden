import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/viewer";
import { requestPasswordReset } from "./actions";

export const metadata: Metadata = { title: "Recupera password" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  missing: "Inserisci la tua email.",
  rate: "Hai chiesto troppe email di recente. Aspetta qualche minuto e riprova.",
};

export default async function RecoverPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  if (viewer.user || viewer.devMode) redirect("/");

  const sent = params.sent === "1";
  const error = params.error ? ERRORS[params.error] : undefined;

  return (
    <main className="login">
      <form className="login-card" action={requestPasswordReset}>
        <h1>Recupera la password</h1>

        {sent ? (
          <p className="notice" role="status">
            Se esiste un account con questa email, ti abbiamo inviato un link per scegliere una nuova password.
            Aprilo dallo stesso dispositivo e browser da cui l&apos;hai richiesto.
          </p>
        ) : (
          <>
            <p className="login-lead">Scrivi l&apos;email del tuo account: ti mandiamo un link per scegliere una nuova password.</p>
            {error && (
              <p className="notice notice-error" role="alert">
                {error}
              </p>
            )}
            <label>
              Email
              <input type="email" name="email" autoComplete="email" required />
            </label>
            <div className="login-actions">
              <button type="submit" className="button">
                Invia il link
              </button>
            </div>
          </>
        )}

        <p className="guest-entry">
          <Link href="/login">Torna all&apos;accesso</Link>
        </p>
      </form>
    </main>
  );
}
