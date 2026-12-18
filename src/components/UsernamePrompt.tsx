"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { getUsername, onLocalWrite, saveUsername } from "@/lib/localStore";
import { BracketError, claimUsername, USERNAME_PATTERN } from "@/lib/bracket-leagues";

const FIELD =
  "w-full min-w-0 border border-border bg-transparent px-3 py-2.5 text-sm text-ink-primary outline-none placeholder:text-ink-muted focus:border-ink-primary";

/**
 * Signed in with no username — just signed up, however (an email and password, Google, Apple), or an account from
 * before there were usernames — a username's asked for straight away, over the page, before anything else: what other
 * players see of you (the Bracket Challenge's leaderboards), never your real name. The account's own copy is looked at
 * first, so one picked on another device (not yet synced down here) isn't asked for again. It's not closed till one's
 * saved — unless the bracket function that checks no one else has it can't be reached: then it can be put off till
 * next time (Settings has it too).
 */
export function UsernamePrompt() {
  const { session, loaded } = useSession();
  const userId = session?.user.id ?? null;
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setLocal(getUsername());
    read();
    return onLocalWrite(read);
  }, []);

  // Whether the account's own copy has none either (null: not known yet).
  const [missing, setMissing] = useState<{ userId: string; none: boolean } | null>(null);
  useEffect(() => {
    if (!supabaseConfigured || !loaded || !userId || local === null || local) return;
    let live = true;
    void (async () => {
      const { data, error } = await supabase.from("app_data").select("username:data->>username").eq("user_id", userId).maybeSingle();
      // (Not reached: asked again next time, rather than over the page now.)
      if (!live || error) return;
      const saved = typeof data?.username === "string" ? data.username.trim() : "";
      if (USERNAME_PATTERN.test(saved)) saveUsername(saved);
      else setMissing({ userId, none: true });
    })();
    return () => {
      live = false;
    };
  }, [loaded, userId, local]);

  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; canWait: boolean } | null>(null);
  const [later, setLater] = useState(false);

  if (!userId || local === null || local || later || missing?.userId !== userId || !missing.none) return null;

  const name = typed.trim();
  const valid = USERNAME_PATTERN.test(name);
  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      saveUsername(await claimUsername(name));
    } catch (e) {
      // Taken (or turned down as no username): another's to be picked. Anything else — the function not reached, or
      // not knowing usernames yet — isn't yours to fix: it can wait.
      const yours = e instanceof BracketError && e.status === 409;
      setProblem({ text: yours ? e.message : "Couldn't check usernames right now.", canWait: !yours });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-page/80 px-4 backdrop-blur-[2px]">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="username-prompt-title"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex w-full max-w-sm flex-col gap-3 border border-ink-muted/60 bg-page p-5 shadow-[0_0_24px_color-mix(in_srgb,var(--ink-primary)_12%,transparent)]"
      >
        <h2 id="username-prompt-title" className="text-sm font-extrabold uppercase tracking-wide text-ink-primary">
          Pick a username
        </h2>
        <p className="text-xs text-ink-secondary">It&rsquo;s what other players see on the Bracket Challenge&rsquo;s leaderboards &mdash; never your real name.</p>
        <input
          value={typed}
          maxLength={20}
          autoFocus
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Username"
          aria-label="Username"
          onChange={(e) => {
            setTyped(e.target.value);
            setProblem(null);
          }}
          className={FIELD}
        />
        {problem ? (
          <p className="text-xs text-[var(--status-critical)]">{problem.text}</p>
        ) : name && !valid ? (
          <p className="text-xs text-ink-muted">3 to 20 letters, numbers, dots, dashes or underscores.</p>
        ) : null}
        <button
          type="submit"
          disabled={busy || !valid}
          className="flex w-full items-center justify-center px-4 py-2.5 text-sm font-semibold text-[var(--map-tag-ink)] transition-colors hover:opacity-90 disabled:opacity-40 bg-[var(--map-tag)]"
        >
          {busy ? "Saving…" : "Save username"}
        </button>
        {problem?.canWait ? (
          <button type="button" onClick={() => setLater(true)} className="self-center text-xs text-ink-secondary hover:text-ink-primary">
            Set it later in Settings
          </button>
        ) : null}
      </form>
    </div>
  );
}
