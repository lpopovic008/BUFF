// Talks to the separately-deployed FastAPI backend's POST /recap/generate —
// the one feature in this static-export site that needs a real server, since
// the Gemini API key it calls with can't live in client-side code. The base
// URL is baked in at build time (see .github/workflows/deploy.yml's
// NEXT_PUBLIC_API_BASE_URL) the same way NEXT_PUBLIC_GOOGLE_CLIENT_ID is.

export interface RecapAiFacts {
  leagueName: string;
  week: number;
  /** One line per matchup, e.g. "Gridiron Gang def. Danger Zone 128.4-101.2". */
  matchups: string[];
  highScorer?: string;
  standingsLeader?: string;
}

export async function generateAiRecap(facts: RecapAiFacts): Promise<string> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw new Error("The recap-writer backend isn't configured yet.");
  }

  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}/recap/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        league_name: facts.leagueName,
        week: facts.week,
        matchups: facts.matchups,
        high_scorer: facts.highScorer || undefined,
        standings_leader: facts.standingsLeader || undefined,
      }),
    });
  } catch {
    // The request never got an answer the browser would hand over — the backend asleep, down, or not allowing this
    // site's address — which browsers report only as a bare "Load failed" / "Failed to fetch".
    throw new Error("Couldn't reach the recap writer. It may be waking up — try again in a minute.");
  }

  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.detail || `The recap writer is unavailable right now (${res.status}).`);
  }

  const data = (await res.json()) as { text: string };
  return data.text;
}
