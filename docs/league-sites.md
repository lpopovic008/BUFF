# Leagues on other sites

Besides Sleeper, the app reads leagues on **ESPN**, **Yahoo**, **MyFantasyLeague** and **Fleaflicker**. Each one
goes through the app as a Sleeper league does: `src/lib/sleeper.ts` hands any request for one to that site's
adapter in `src/lib/sites/`, which answers it in Sleeper's own shape (the league, its managers, rosters, a week's
matchups and moves, its drafts and brackets), its players matched to Sleeper's (see `sites/player-map.ts`).

A league is added in **Settings → Leagues** by pasting its link. Every league is in the one list there, each marked
with its site.

| Site | Read how | Needs |
| --- | --- | --- |
| ESPN, public league | Straight from the browser | Nothing |
| ESPN, private league | Through the `league-sites` function | Your ESPN login cookies (Settings → Leagues → ESPN login), and the function set up |
| MyFantasyLeague | From the browser, else through the function | The function, if MFL won't let a browser read it |
| Fleaflicker | From the browser, else through the function | The function, if Fleaflicker won't let a browser read it |
| Yahoo | Through the function | Signing in to Yahoo, the function set up, and a Yahoo app |

Until a league can be read, it's in the list **link only**: it opens on its site, and isn't on the rest of the app's
pages.

## Setting up the `league-sites` function (once)

The function's code is `supabase/functions/league-sites/index.ts`. It runs on this app's Supabase project.

The **Deploy Supabase functions** workflow deploys it (see docs/app-store.md, step 6). Or, by hand:

1. In the Supabase dashboard, open **Edge Functions → Deploy a new function → Via Editor**.
2. Name it `league-sites`, paste in the whole of `supabase/functions/league-sites/index.ts`, and deploy it.
3. In the function's **Details** (or settings), turn **Verify JWT** (Enforce JWT verification) **off**. The app calls
   it with its publishable key, not a signed-in user's token. The function itself only fetches from the fantasy
   sites it lists, and only answers the app's own pages.

That's all ESPN private leagues, MyFantasyLeague and Fleaflicker need.

## Yahoo (once more)

Yahoo only lets an app read your leagues once you've signed in to Yahoo for it, through an app registered with
Yahoo:

1. At <https://developer.yahoo.com/apps/create/>, create an app:
   - **Application type**: Web Application
   - **Redirect URI(s)**: `https://commish.win/settings/yahoo` (the site's own address — Yahoo checks it exactly)
   - **API permissions**: Fantasy Sports → Read
2. Copy its **Client ID** and **Client Secret**.
3. In the Supabase dashboard, **Edge Functions → Secrets**, add `YAHOO_CLIENT_ID` and `YAHOO_CLIENT_SECRET` with them.

Then **Settings → Leagues → Sign in to Yahoo** signs you in and adds your Yahoo leagues. Your Yahoo sign-in is kept in
that browser, and — signed in to the app — with your account, so every device you sign in on has it; until you
remove it.

Until both secrets are there, Yahoo leagues stay **link only** and the sign-in button says Yahoo isn't available yet.

## What carries over, and what doesn't

ESPN and Yahoo leagues get what Sleeper leagues get — lineups and live scores, standings, matchups and the score
graph, the bench, write-ups, payouts, the league's history back through its earlier seasons, trades and the trade
floor, player cards and values — with these differences:

- **Players are matched to Sleeper's** by name, position and team (see `sites/player-map.ts`); one that can't be
  matched (a rare name clash, a player Sleeper doesn't list) shows without a photo, value or projection.
- **Scoring**: each site's own scoring is read and put in Sleeper's terms where Sleeper has the same stat; a stat
  Sleeper has no like for (yardage bonuses, return yards, a defense's yards allowed) isn't in projections. The
  points each site reports for its own games are used as they are.
- **Traded future picks**: ESPN doesn't trade them at all. Yahoo trades picks only for the coming draft, and only
  where the league allows it; those come with each trade, but Yahoo has no list of who holds which future pick, so
  the trade floor's pick columns are Sleeper's alone.
- **Push notifications** (scoring, lineup, result and trade alerts) are Sleeper leagues' alone for now: they're sent
  by the app's server (supabase/functions/notify), which reads only Sleeper's leagues. A public ESPN league could be
  added to it; a private ESPN league or a Yahoo one would need it to read their logins from your account.
- **Private ESPN leagues** need your ESPN login cookies, as below.

## ESPN login cookies (private ESPN leagues)

ESPN has no sign-in for other apps; a private league is read with the two cookies ESPN's own site keeps once you're
logged in there:

1. Log in at <https://fantasy.espn.com> in a desktop browser.
2. Open the browser's developer tools → **Application** (Chrome) or **Storage** (Firefox) → **Cookies** →
   `https://fantasy.espn.com`.
3. Copy the values of `espn_s2` and `SWID` into **Settings → Leagues → ESPN login**.

They're kept in that browser, and — signed in to the app — with your account (synced as the leagues are, see
supabase-sync.ts), so every device you sign in on can read the league; never in a backup file. Removing them in
Settings removes them from the account too. They're sent only to ESPN, by way of the function.
