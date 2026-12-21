import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getViewer } from "@/lib/auth/viewer";
import { safeNext } from "@/lib/auth/safeNext";
import { signIn, signUp } from "./actions";

export const metadata: Metadata = { title: "Accedi" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  missing: "Inserisci email e password.",
  credentials: "Email o password non corretti.",
  weak: "La password deve avere almeno 8 caratteri.",
  mismatch: "Le due password non coincidono.",
  signup: "Non è stato possibile creare l'account. Riprova.",
  callback: "Il link di conferma non è valido o è scaduto.",
};
const MESSAGES: Record<string, string> = {
  confirm: "Controlla la tua email: ti abbiamo inviato un link per confermare l'account.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; message?: string; mode?: string }>;
}) {
  const params = await searchParams;
  const viewer = await getViewer();
  if (viewer.user || viewer.devMode) redirect("/");

  return (
    <main className="login">
      <AuthForm
        signIn={signIn}
        signUp={signUp}
        next={safeNext(params.next)}
        initialMode={params.mode === "signup" ? "signup" : "login"}
        error={params.error ? ERRORS[params.error] : undefined}
        message={params.message ? MESSAGES[params.message] : undefined}
      />
    </main>
  );
}
