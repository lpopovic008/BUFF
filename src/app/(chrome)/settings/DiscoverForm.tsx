"use client";

import { useState } from "react";
import { discoverAndSaveLeagues, UserNotFoundError } from "@/lib/discover";
import { getCurrentSeason } from "@/lib/sleeper";
import { IconButton } from "@/components/ui/IconButton";
import { SearchIcon } from "@/components/ui/Icon";

/** Finds your Sleeper leagues by your username — this season's, always (see getCurrentSeason). */
export function DiscoverForm({ defaultUsername, onDiscovered }: { defaultUsername: string; onDiscovered: () => void }) {
  const [username, setUsername] = useState(defaultUsername);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) {
      setError("Username is required.");
      return;
    }
    setIsPending(true);
    setError(null);
    try {
      await discoverAndSaveLeagues(username.trim(), await getCurrentSeason());
      onDiscovered();
    } catch (err) {
      setError(
        err instanceof UserNotFoundError
          ? err.message
          : "Couldn't reach Sleeper's API. Check your connection and try again."
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-medium text-ink-secondary">Username</span>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          
          required
          className="w-full min-w-0 border border-border bg-transparent px-3 py-2 text-sm text-ink-primary outline-none focus:border-ink-primary"
        />
      </label>
      <IconButton
        icon={<SearchIcon />}
        label={isPending ? "Finding leagues…" : "Find leagues"}
        type="submit"
        disabled={isPending}
        variant="primary"
      />
      {error ? <p className="basis-full text-sm text-status-critical">{error}</p> : null}
    </form>
  );
}
