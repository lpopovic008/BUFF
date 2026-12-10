"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Capacitor } from "@capacitor/core";
import { SITE_EMAIL } from "@/lib/site";
import { SUGGESTION_MAX, supportLinks } from "@/lib/support";

const noChange = () => () => {};

/** What a message is about: its email's subject. */
const KINDS = ["Bug", "Feature idea", "Feedback", "Something else"] as const;

/**
 * Anything for the app's developer — a bug, a feature idea, a comment — written here and sent from your own email
 * app, addressed to the app's (SITE_EMAIL), what it's about as its subject; or written straight to that address. And,
 * for anyone who'd like to, a tip for them, straight to their own account (see support.ts). Tips aren't offered in the
 * iPhone app, where the App Store doesn't allow paying the developer outside it.
 */
export function SupportSection() {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("Feedback");
  const native = useSyncExternalStore(noChange, () => Capacitor.isNativePlatform(), () => false);
  const links = native ? [] : supportLinks();

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim().slice(0, SUGGESTION_MAX);
    if (!body) return;
    const q = new URLSearchParams({ subject: `Commish: ${kind}`, body });
    // (Spaces as %20, not +, which some mail apps show as it is.)
    window.location.href = `mailto:${SITE_EMAIL}?${q.toString().replace(/\+/g, "%20")}`;
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={send} className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="What it's about">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`border px-2.5 py-1 text-xs font-semibold transition-colors ${
                kind === k ? "border-[var(--map-tag)] bg-[var(--map-tag)] text-[var(--map-tag-ink)]" : "border-border text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
        <textarea
          aria-label="Your message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={SUGGESTION_MAX}
          rows={4}
          placeholder="A bug, an idea, a question, anything…"
          className="w-full resize-y border border-border bg-transparent px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted"
        />
        <div className="flex items-center justify-between gap-2">
          <a href={`mailto:${SITE_EMAIL}`} className="text-xs text-ink-muted underline decoration-dotted hover:text-ink-secondary">
            {SITE_EMAIL}
          </a>
          <button
            type="submit"
            disabled={!text.trim()}
            className="border border-[var(--map-tag)] bg-[var(--map-tag)] px-4 py-1.5 text-sm font-medium text-[var(--map-tag-ink)] transition-opacity disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </form>

      {links.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-grid pt-4">
          <span className="text-sm text-ink-secondary">Like the app? Tips go straight to its developer.</span>
          <ul className="flex flex-col gap-2">
            {links.map((link) => (
              <li key={link.label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border border-border px-4 py-1.5 text-sm font-medium text-ink-primary transition-colors hover:bg-page"
                >
                  {link.label}
                </a>
                <span className="text-xs text-ink-muted">{link.note}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex gap-4 border-t border-grid pt-3 text-xs text-ink-muted">
        <Link href="/support" className="underline decoration-dotted hover:text-ink-secondary">
          Support
        </Link>
        <Link href="/privacy" className="underline decoration-dotted hover:text-ink-secondary">
          Privacy
        </Link>
      </div>
    </div>
  );
}
