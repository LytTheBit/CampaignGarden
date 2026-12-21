import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PasswordField from "@/components/PasswordField";
import { getViewer } from "@/lib/auth/viewer";
import { updatePassword } from "./actions";

export const metadata: Metadata = { title: "Nuova password" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  weak: "La password deve avere almeno 8 caratteri.",
  mismatch: "Le due password non coincidono.",
  same: "La nuova password deve essere diversa da quella attuale.",
  failed: "Non è stato possibile salvare la password. Riprova.",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  // Only reachable with the session created by the recovery link.
  if (!viewer.user) redirect("/login?error=callback");

  const error = params.error ? ERRORS[params.error] : undefined;

  return (
    <main className="login">
      <form className="login-card" action={updatePassword}>
        <h1>Nuova password</h1>
        <p className="login-lead">Scegli la password che userai per entrare nella wiki.</p>
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        <PasswordField name="password" label="Nuova password" autoComplete="new-password" />
        <PasswordField name="password_confirm" label="Conferma password" autoComplete="new-password" />
        <div className="login-actions">
          <button type="submit" className="button">
            Salva password
          </button>
        </div>
      </form>
    </main>
  );
}
