// Something that went wrong, told to whoever's using the app in plain words: the site is public, so what failed
// underneath — a status code, a server's own message — goes to the browser's console for whoever's fixing it, and
// never onto the page.

/** `said`, the plain words for what went wrong — the error itself kept to the console. */
export function quietError(e: unknown, said: string): string {
  console.warn(e);
  return said;
}

/** What's said when a league (on any site) can't be read just now. */
export const LEAGUE_UNREACHABLE = "Couldn’t load your league just now. Try again in a moment.";
