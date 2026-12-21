"use client";

import Link from "next/link";
import { useState } from "react";
import PasswordField from "./PasswordField";

type Mode = "login" | "signup";

interface Props {
  signIn: (formData: FormData) => void | Promise<void>;
  signUp: (formData: FormData) => void | Promise<void>;
  next: string;
  initialMode: Mode;
  error?: string;
  message?: string;
}

export default function AuthForm({ signIn, signUp, next, initialMode, error, message }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [localError, setLocalError] = useState<string>();
  const signup = mode === "signup";

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (!signup) return;
    const data = new FormData(e.currentTarget);
    if (data.get("password") !== data.get("password_confirm")) {
      e.preventDefault();
      setLocalError("Le due password non coincidono.");
    }
  }

  return (
    <form className="login-card" action={signup ? signUp : signIn} onSubmit={onSubmit}>
      <h1>{signup ? "Crea un account" : "Accedi alla wiki"}</h1>

      <div className="auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={!signup} onClick={() => { setMode("login"); setLocalError(undefined); }}>
          Entra
        </button>
        <button type="button" role="tab" aria-selected={signup} onClick={() => { setMode("signup"); setLocalError(undefined); }}>
          Crea account
        </button>
      </div>

      {signup && (
        <p className="login-lead">
          Il Master dovrà approvare il tuo account prima che tu possa leggere le pagine riservate ai giocatori.
        </p>
      )}

      {(localError ?? error) && (
        <p className="notice notice-error" role="alert">
          {localError ?? error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <input type="hidden" name="next" value={next} />
      <label>
        Email
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <PasswordField name="password" label="Password" autoComplete={signup ? "new-password" : "current-password"} />
      {signup && (
        <>
          <PasswordField name="password_confirm" label="Conferma password" autoComplete="new-password" />
          <label>
            Nome visibile
            <input type="text" name="display_name" autoComplete="nickname" maxLength={60} />
          </label>
        </>
      )}

      <div className="login-actions">
        <button type="submit" className="button">
          {signup ? "Crea account" : "Entra"}
        </button>
      </div>

      {!signup && (
        <p className="guest-entry">
          <Link href="/recupera-password">Password dimenticata?</Link>
        </p>
      )}

      <p className="guest-entry">
        oppure <Link href="/">continua come ospite</Link>
        <span className="hint"> (sola lettura, senza le pagine delle persone)</span>
      </p>
    </form>
  );
}
