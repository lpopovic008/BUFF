// Talks to the separately-deployed FastAPI backend's POST /recap/generate —
// the one feature in this static-export site that needs a real server, since
// the Gemini API key it calls with can't live in client-side code. The base
// URL is baked in at build time (see .github/workflows/deploy.yml's
// NEXT_PUBLIC_API_BASE_URL) the same way NEXT_PUBLIC_GOOGLE_CLIENT_ID is.

export interface RecapAiFacts {
  leagueName: string;
  week: number;
  /** One line per matchup, e.g. "Gridiron Gang def. Danger Zone 128.42-101.18". */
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

/** What a section's Details are written from: the section's name and what it shows, a line each. */
export interface DetailAiFacts {
  leagueName: string;
  week: number;
  section: string;
  facts: string[];
}

/**
 * A line or two of commentary for one section of the write-up (its Details), from the backend's POST /recap/detail.
 * A backend not yet redeployed with it (404) is asked through /recap/generate instead, told to keep to the section.
 */
export async function generateAiDetail(facts: DetailAiFacts): Promise<string> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw new Error("The recap-writer backend isn't configured yet.");
  }
  const root = base.replace(/\/$/, "");
  const post = (path: string, body: unknown) =>
    fetch(`${root}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  let res: Response;
  try {
    res = await post("/recap/detail", { league_name: facts.leagueName, week: facts.week, section: facts.section, facts: facts.facts });
    if (res.status === 404) {
      res = await post("/recap/generate", {
        league_name: facts.leagueName,
        week: facts.week,
        matchups: facts.facts,
        tone: `a witty, lightly roasting fantasy football league commissioner, writing only one or two sentences about the "${facts.section}" section and nothing else`,
      });
    }
  } catch {
    throw new Error("Couldn't reach the recap writer. It may be waking up — try again in a minute.");
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.detail || `The recap writer is unavailable right now (${res.status}).`);
  }
  const data = (await res.json()) as { text: string };
  return data.text;
}
