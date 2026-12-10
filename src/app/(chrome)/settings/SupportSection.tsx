"use client";

import { useState } from "react";
import Link from "next/link";
import { SITE_EMAIL } from "@/lib/site";
import { SUGGESTION_MAX } from "@/lib/support";
import { supabase } from "@/lib/supabase";

/** What the box asks for, in it until something's typed. */
const PROMPT = "Contact us\n- Report a bug\n- Ask for a feature\n- Questions about your membership";

/**
 * Anything for the app's developer, written in one box and sent straight to its inbox (SITE_EMAIL) by the contact
 * function (supabase/functions/contact) — or, where that can't be reached, from your own email app. The address under
 * it for anyone who'd rather write from their own.
 */
export function SupportSection() {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim().slice(0, SUGGESTION_MAX);
    if (!message || state === "sending") return;
    setState("sending");
    const { data, error } = await supabase.functions
      .invoke("contact", { method: "POST", body: { message } })
      .catch(() => ({ data: null, error: true }));
    if (error || !data?.sent) {
      // Not reached: sent from the email app instead, written as it is. (Spaces as %20, not +, which some show as is.)
      const q = new URLSearchParams({ subject: "Commish", body: message });
      window.location.href = `mailto:${SITE_EMAIL}?${q.toString().replace(/\+/g, "%20")}`;
      setState("idle");
      return;
    }
    setText("");
    setState("sent");
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-2">
      <textarea
        aria-label="Contact us"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (state === "sent") setState("idle");
        }}
        maxLength={SUGGESTION_MAX}
        rows={5}
        placeholder={PROMPT}
        className="w-full resize-y border border-border bg-transparent px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-3 text-xs text-ink-muted">
          <a href={`mailto:${SITE_EMAIL}`} className="truncate underline decoration-dotted hover:text-ink-secondary">
            {SITE_EMAIL}
          </a>
          <Link href="/privacy" className="underline decoration-dotted hover:text-ink-secondary">
            Privacy
          </Link>
        </span>
        <span className="flex shrink-0 items-center gap-3">
          {state === "sent" ? <span className="text-xs text-status-good">Sent — thanks!</span> : null}
          <button
            type="submit"
            disabled={!text.trim() || state === "sending"}
            className="bg-[var(--map-tag)] px-4 py-1.5 text-sm font-medium text-[var(--map-tag-ink)] transition-opacity disabled:opacity-40"
          >
            {state === "sending" ? "Sending…" : "Send"}
          </button>
        </span>
      </div>
    </form>
  );
}
