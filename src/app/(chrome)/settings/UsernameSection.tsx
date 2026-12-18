"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase";
import { getUsername, onLocalWrite, saveUsername } from "@/lib/localStore";
import { claimUsername, USERNAME_PATTERN } from "@/lib/bracket-leagues";

const FIELD =
  "min-w-0 flex-1 border border-ink-muted/60 bg-page/70 px-2 py-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-ink-primary focus:outline-none";

/**
 * Your username, once you're signed in: what other players see of you on the Bracket Challenge's leaderboards — never
 * your real name. Any you like that no one else has (upper or lower case alike); saved once the bracket function's
 * checked that, and kept with your account. Signed out, nothing here.
 */
export function UsernameSection() {
  const { session, loaded } = useSession();
  const [saved, setSaved] = useState("");
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const read = () => {
      const name = getUsername();
      setSaved(name);
      // (Not while you're typing a new one.)
      setTyped((was) => (document.activeElement?.id === "username-input" ? was : name));
    };
    read();
    return onLocalWrite(read);
  }, []);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  if (!supabaseConfigured || !loaded || !session) return null;

  const name = typed.trim();
  const valid = USERNAME_PATTERN.test(name);
  const changed = name !== saved;
  const save = async () => {
    if (!valid || !changed || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const got = await claimUsername(name);
      saveUsername(got);
      setSaid({ ok: true, text: "Saved." });
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Error ? e.message : "Couldn't save it." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="username" className="flex scroll-mt-4 flex-col gap-2">
      <h2 className="text-xs font-bold uppercase tracking-wide text-ink-primary">Username</h2>
      <p className="text-xs text-ink-secondary">What other players see on the Bracket Challenge&rsquo;s leaderboards &mdash; never your real name.</p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          id="username-input"
          value={typed}
          maxLength={20}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Pick a username"
          aria-label="Username"
          onChange={(e) => {
            setTyped(e.target.value);
            setSaid(null);
          }}
          className={FIELD}
        />
        <button
          type="submit"
          disabled={busy || !valid || !changed}
          className="shrink-0 border border-ink-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-primary transition-colors hover:bg-ink-primary hover:text-page disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      {said ? (
        <p className={`text-xs ${said.ok ? "text-[var(--status-good)]" : "text-[var(--status-critical)]"}`}>{said.text}</p>
      ) : name && !valid ? (
        <p className="text-xs text-ink-muted">3 to 20 letters, numbers, dots, dashes or underscores.</p>
      ) : null}
    </section>
  );
}
