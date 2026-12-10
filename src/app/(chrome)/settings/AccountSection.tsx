"use client";

import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { SignOutIcon, UploadIcon, UserIcon } from "@/components/ui/Icon";
import { Popup } from "@/components/ui/Popup";
import { useSession, signUpWithEmail, signInWithEmail, signInWithProvider, signOut, OAuthProvider } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase";
import { useIsNativeApp } from "@/lib/native";
import { APPLE_SIGN_IN, AppleLogo } from "@/components/AuthChoices";

/**
 * Your account, on one row: you in a circle (as the trade calculator's teams are) — your Google picture, else your
 * initial — your email beside it, and signing out at the row's right. Signed in, everything this device keeps (leagues,
 * logins for other sites, settings, write-ups) is saved to the account as it changes and is on every device you sign in
 * on (see supabase-sync); signed out, the empty circle and a way to sign in. Without an account the app keeps working
 * as it does, on this device alone.
 */
export function AccountSection() {
  const { session, loaded } = useSession();
  const [signingIn, setSigningIn] = useState(false);

  if (!supabaseConfigured) {
    return <p className="text-sm text-ink-secondary">Accounts aren&rsquo;t configured for this build.</p>;
  }
  if (!loaded) {
    return <p className="text-sm text-ink-secondary">Loading…</p>;
  }
  if (session) {
    const meta = (session.user.user_metadata ?? {}) as { avatar_url?: string; picture?: string };
    return <AccountRow email={session.user.email ?? ""} picture={meta.avatar_url ?? meta.picture ?? null} />;
  }
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink-muted text-ink-muted" aria-hidden>
          <UserIcon />
        </span>
        <span className="min-w-0 flex-1 text-sm text-ink-secondary">Sign in to keep your leagues and settings on every device.</span>
        <button
          type="button"
          onClick={() => setSigningIn(true)}
          className="shrink-0 border border-[var(--map-tag)] bg-[var(--map-tag)] px-3 py-1.5 text-sm font-medium text-[var(--map-tag-ink)]"
        >
          Sign in
        </button>
      </div>
      <Popup title="Sign in" open={signingIn} onClose={() => setSigningIn(false)}>
        <SignedOutView />
      </Popup>
    </>
  );
}

function AccountRow({ email, picture }: { email: string; picture: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-[1.5px] border-ink-primary" aria-hidden>
        {picture && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element -- a remote Google picture on a static export
          <img src={picture} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(true)} />
        ) : (
          <span className="text-lg font-extrabold uppercase text-ink-primary">{email.charAt(0)}</span>
        )}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-primary" title={email}>
        {email}
      </span>
      <IconButton icon={<SignOutIcon />} label="Sign out" onClick={() => signOut()} />
    </div>
  );
}

const PROVIDERS: { id: OAuthProvider; label: string; className: string; logo?: () => React.ReactElement }[] = [
  // In Apple's own look: black (white in the dark), its logo first.
  ...(APPLE_SIGN_IN
    ? [{ id: "apple" as const, label: "Sign in with Apple", className: "flex items-center gap-2 bg-ink-primary px-4 py-2 text-sm font-semibold text-page", logo: AppleLogo }]
    : []),
  { id: "google", label: "Sign in with Google", className: "border border-border bg-transparent px-4 py-2 text-sm font-medium text-ink-primary transition-colors hover:bg-border/20" },
];

function SignedOutView() {
  // In the app, Google's offered only beside Apple (the App Store's rule): without Apple set up, email alone.
  const native = useIsNativeApp();
  const providers = native && !APPLE_SIGN_IN ? [] : PROVIDERS;
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedUp, setSignedUp] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsPending(true);
    setError(null);
    setSignedUp(false);
    if (mode === "signUp") {
      const { error, needsEmailConfirmation } = await signUpWithEmail(email, password);
      setIsPending(false);
      if (error) {
        setError(error);
        return;
      }
      // If confirmation isn't required, signUp already started a session —
      // useSession picks it up on its own and this component unmounts in
      // favor of SignedInView, so there's nothing else to do here.
      if (needsEmailConfirmation) setSignedUp(true);
      return;
    }
    const { error } = await signInWithEmail(email, password);
    setIsPending(false);
    if (error) setError(error);
  }

  return (
    <div className="flex flex-col gap-4">
      {providers.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-2">
            {providers.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={async () => {
                  const { error } = await signInWithProvider(p.id);
                  if (error) setError(error);
                }}
                className={p.className}
              >
                {p.logo ? <p.logo /> : null}
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs text-ink-muted">
            <div className="h-px flex-1 bg-border" />
            or
            <div className="h-px flex-1 bg-border" />
          </div>
        </>
      ) : null}

      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 basis-full flex-col gap-1 sm:basis-auto sm:flex-1">
          <span className="text-sm font-medium text-ink-secondary">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full min-w-0 border border-border bg-transparent px-3 py-2 text-sm text-ink-primary outline-none focus:border-ink-primary"
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm font-medium text-ink-secondary">Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            className="w-full min-w-0 border border-border bg-transparent px-3 py-2 text-sm text-ink-primary outline-none focus:border-ink-primary"
          />
        </label>
        <IconButton
          icon={<UploadIcon />}
          label={isPending ? "Working…" : mode === "signUp" ? "Sign up" : "Sign in"}
          type="submit"
          disabled={isPending}
          variant="primary"
        />
      </form>

      <button
        type="button"
        onClick={() => {
          setMode(mode === "signUp" ? "signIn" : "signUp");
          setError(null);
          setSignedUp(false);
        }}
        className="self-start text-xs font-medium text-ink-secondary underline decoration-dotted hover:text-ink-primary"
      >
        {mode === "signUp" ? "Sign in" : "Create account"}
      </button>

      {error ? <p className="text-xs text-status-critical">{error}</p> : null}
      {signedUp ? (
        <p className="text-xs text-status-good">
          Check your email to confirm, then sign in.
        </p>
      ) : null}
    </div>
  );
}
