"use client";

// The ways to sign in, as the opening screen offers them (see Welcome) — and what Settings' Account section shares with
// it: Sign in with Apple's logo and whether it's set up.

import { useState } from "react";
import { signInWithEmail, signInWithProvider, signUpWithEmail, type OAuthProvider } from "@/lib/auth";
import { useIsNativeApp } from "@/lib/native";

/** Whether Sign in with Apple's set up (in Supabase, see docs/app-store.md): until it is, its button's left out. */
export const APPLE_SIGN_IN = process.env.NEXT_PUBLIC_APPLE_SIGN_IN === "1";

/** Apple's logo, as its sign-in button has to show it (Apple's own rules for the button). */
export function AppleLogo() {
  return (
    <svg viewBox="0 0 170 170" aria-hidden className="h-[1.1em] w-[1.1em] fill-current">
      <path d="M150.4 130.3c-2.7 6.3-6 12.1-9.7 17.4-5.1 7.3-9.3 12.3-12.6 15.1-5 4.6-10.4 7-16.2 7.1-4.2 0-9.2-1.2-15-3.6-5.9-2.4-11.2-3.6-16.1-3.6-5.1 0-10.6 1.2-16.5 3.6-5.9 2.4-10.7 3.7-14.3 3.8-5.5.2-11.1-2.2-16.6-7.3-3.6-3.1-8-8.3-13.4-15.8-5.7-8-10.4-17.3-14.1-27.9C1.9 108.1 0 97 0 86.3c0-12.3 2.7-22.9 8-31.8 4.2-7.2 9.8-12.8 16.7-17 7-4.1 14.5-6.3 22.6-6.4 4.4 0 10.3 1.4 17.5 4.1 7.2 2.7 11.8 4.1 13.8 4.1 1.5 0 6.6-1.6 15.3-4.8 8.2-3 15.1-4.2 20.8-3.7 15.4 1.2 26.9 7.3 34.6 18.2-13.7 8.3-20.5 20-20.4 35 .1 11.7 4.4 21.4 12.8 29.1 3.8 3.6 8.1 6.4 12.8 8.4-1 3-2.1 5.8-3.2 8.6zM119 3.4c0 9.2-3.4 17.8-10 25.7-8 9.4-17.8 14.8-28.3 14-.1-1.1-.2-2.3-.2-3.5 0-8.8 3.8-18.2 10.6-25.9 3.4-3.9 7.7-7.1 12.9-9.7 5.2-2.5 10.1-3.9 14.7-4.2.2 1.2.3 2.4.3 3.6z" />
    </svg>
  );
}

/** Google's "G", in its own four colors (as Google asks its sign-in button show it). */
export function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="h-[1.1em] w-[1.1em]">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

const WIDE = "flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40";
const FIELD = "w-full min-w-0 border border-border bg-transparent px-3 py-2.5 text-sm text-ink-primary outline-none placeholder:text-ink-muted focus:border-ink-primary";

/**
 * Signing in, as the opening screen has it: Google and Apple (in the app, Google only beside Apple — the App Store's
 * rule), then an email and password — to sign in, or to make an account. Google and Apple come back to `returnPath`.
 */
export function SignInChoices({ returnPath = "/" }: { returnPath?: string }) {
  const native = useIsNativeApp();
  const offerGoogle = !native || APPLE_SIGN_IN;
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  const provider = async (id: OAuthProvider) => {
    setError(null);
    const { error } = await signInWithProvider(id, returnPath);
    if (error) setError(error);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCheckEmail(false);
    if (mode === "signUp") {
      const { error, needsEmailConfirmation } = await signUpWithEmail(email, password);
      setBusy(false);
      if (error) setError(error);
      else if (needsEmailConfirmation) setCheckEmail(true);
      return;
    }
    const { error } = await signInWithEmail(email, password);
    setBusy(false);
    if (error) setError(error);
  }

  return (
    <div className="flex w-full flex-col gap-3">
      {offerGoogle ? (
        <button type="button" onClick={() => provider("google")} className={`${WIDE} border border-border text-ink-primary hover:border-ink-primary`}>
          <GoogleLogo />
          Continue with Google
        </button>
      ) : null}
      {APPLE_SIGN_IN ? (
        // In Apple's own look: black (white in the dark), its logo first.
        <button type="button" onClick={() => provider("apple")} className={`${WIDE} bg-ink-primary text-page hover:opacity-90`}>
          <AppleLogo />
          Continue with Apple
        </button>
      ) : null}
      {offerGoogle || APPLE_SIGN_IN ? (
        <div className="flex items-center gap-3 text-xs text-ink-muted">
          <div className="h-px flex-1 bg-border" />
          or
          <div className="h-px flex-1 bg-border" />
        </div>
      ) : null}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="Email" autoComplete="email" aria-label="Email" className={FIELD} />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={6}
          placeholder={mode === "signUp" ? "Password (6 or more characters)" : "Password"}
          autoComplete={mode === "signUp" ? "new-password" : "current-password"}
          aria-label="Password"
          className={FIELD}
        />
        <button type="submit" disabled={busy} className={`${WIDE} bg-[var(--map-tag)] text-[var(--map-tag-ink)] hover:opacity-90`}>
          {busy ? "Working…" : mode === "signUp" ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === "signUp" ? "signIn" : "signUp");
          setError(null);
          setCheckEmail(false);
        }}
        className="self-center text-xs text-ink-secondary hover:text-ink-primary"
      >
        {mode === "signUp" ? (
          <>
            Have an account? <span className="font-bold underline decoration-dotted">Sign in</span>
          </>
        ) : (
          <>
            New here? <span className="font-bold underline decoration-dotted">Create an account</span>
          </>
        )}
      </button>
      {error ? <p className="text-center text-xs font-bold text-status-critical">{error}</p> : null}
      {checkEmail ? <p className="text-center text-xs font-bold text-status-good">Check your email to confirm, then sign in.</p> : null}
    </div>
  );
}
