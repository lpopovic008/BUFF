"use client";

import { useIsNativeApp } from "@/lib/native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { ChevronUpIcon, ChevronDownIcon, EyeIcon, EyeOffIcon, WalkieTalkieIcon, ExternalLinkIcon, PlusCircleIcon, PlusIcon } from "@/components/ui/Icon";
import { AppConfig, TrackedLeague, addSiteLeague, moveLeague, nameLeague, setMyTeam, toggleLeagueHidden } from "@/lib/localStore";
import { getCurrentSeason, getLeague, getLeagueRosters, getLeagueUsers } from "@/lib/sleeper";
import { Site, SITE_LABEL, siteOf } from "@/lib/sites/ids";
import { Popup } from "@/components/ui/Popup";
import { parseLeagueLink } from "@/lib/sites/urls";
import { leagueReadable } from "@/lib/sites/readable";
import { getLogins, onLoginsChange, setLogin } from "@/lib/sites/logins";
import { forgetKept, relayConfigured } from "@/lib/sites/fetch";
import { myId } from "@/lib/sites/teams";
import { yahooClientId, yahooSignInUrl } from "@/lib/sites/yahoo";
import { DiscoverForm } from "./DiscoverForm";
import { Select } from "@/components/ui/Dropdown";

const FIELD = "w-full min-w-0 border border-border bg-transparent px-3 py-2 text-sm text-ink-primary outline-none focus:border-ink-primary";
const LINK_BUTTON =
  "flex h-9 w-9 shrink-0 items-center justify-center text-ink-secondary transition-all duration-150 hover:bg-page hover:text-ink-primary active:scale-90";

/** The site logins kept in this browser (see sites/logins), as they change. */
function useLogins() {
  return useSyncExternalStore(
    onLoginsChange,
    () => JSON.stringify(getLogins()),
    () => "{}"
  );
}

/** The sites, in the order they're offered, and a league link of each, as its placeholder. */
const SITES: Site[] = ["sleeper", "espn", "yahoo", "mfl", "fleaflicker"];
const LINK_EXAMPLE: Partial<Record<Site, string>> = {
  espn: "https://fantasy.espn.com/football/league?leagueId=…",
  yahoo: "https://football.fantasysports.yahoo.com/f1/…",
  mfl: "https://www43.myfantasyleague.com/2026/home/…",
  fleaflicker: "https://www.fleaflicker.com/nfl/leagues/…",
};

/**
 * Every league you've added, from every site, in one list — each marked with its site (by name: their logos are
 * theirs), in your order. One that can't be read here yet is marked link only: it opens on its site, and isn't on the
 * rest of the app's pages. Under the list, the sites you're connected to (Sleeper by your username, ESPN and Yahoo by
 * their logins, MyFantasyLeague and Fleaflicker once you've a league there), in green, and at the line's end a + for the
 * others — each opening a small window to connect to it and add your leagues there.
 */
export function LeaguesSection({ config, onChange }: { config: AppConfig; onChange: () => void }) {
  const logins = JSON.parse(useLogins()) as ReturnType<typeof getLogins>;
  const [open, setOpen] = useState<Site | null>(null);
  const [choosing, setChoosing] = useState(false);
  const has = (site: Site) => config.leagues.some((l) => siteOf(l.leagueId) === site);
  const connected: Record<Site, boolean> = {
    sleeper: Boolean(config.sleeperUsername),
    espn: Boolean(logins.espn),
    yahoo: Boolean(logins.yahoo),
    mfl: has("mfl"),
    fleaflicker: has("fleaflicker"),
  };
  const added = () => {
    onChange();
    setOpen(null);
  };

  return (
    <div className="flex flex-col gap-3">
      {config.leagues.length > 0 ? (
        <ul className="divide-y divide-grid">
          {config.leagues.map((league, i) => (
            <LeagueRow key={league.leagueId} league={league} first={i === 0} last={i === config.leagues.length - 1} onChange={onChange} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-secondary">No leagues yet — pick the site yours are on.</p>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-grid pt-2">
        <div className="flex min-w-0 flex-nowrap items-center gap-x-4 overflow-x-auto [scrollbar-width:none]">
          {SITES.filter((site) => connected[site]).map((site) => (
            <button
              key={site}
              type="button"
              onClick={() => setOpen(site)}
              className="shrink-0 text-sm font-bold text-status-good transition-colors hover:underline"
              title={`Connected to ${SITE_LABEL[site]}`}
            >
              {SITE_LABEL[site]}
            </button>
          ))}
        </div>
        {SITES.some((site) => !connected[site]) ? (
          <IconButton icon={<PlusIcon />} label="Add leagues from another site" variant="bare" onClick={() => setChoosing(true)} />
        ) : null}
      </div>

      <Popup title="Add leagues" open={choosing} onClose={() => setChoosing(false)}>
        <div className="flex flex-col">
          {SITES.filter((site) => !connected[site]).map((site) => (
            <button
              key={site}
              type="button"
              onClick={() => {
                setChoosing(false);
                setOpen(site);
              }}
              className="py-2 text-left text-sm font-bold text-ink-primary transition-colors hover:underline"
            >
              {SITE_LABEL[site]}
            </button>
          ))}
        </div>
      </Popup>

      {SITES.map((site) => (
        <Popup key={site} title={SITE_LABEL[site]} open={open === site} onClose={() => setOpen(null)}>
          <SiteWindow site={site} config={config} signedIn={connected[site]} onAdded={added} />
        </Popup>
      ))}
    </div>
  );
}

/** What connecting to a site takes, and adding your leagues there. */
function SiteWindow({ site, config, signedIn, onAdded }: { site: Site; config: AppConfig; signedIn: boolean; onAdded: () => void }) {
  const native = useIsNativeApp();
  if (site === "sleeper") {
    return (
      <>
        <p className="text-xs text-ink-secondary">Your Sleeper username finds your leagues this season.</p>
        <DiscoverForm defaultUsername={config.sleeperUsername ?? ""} onDiscovered={onAdded} />
      </>
    );
  }
  if (site === "yahoo") {
    // (Yahoo sends you back to the website once you've signed in: there, not in the app.)
    if (native) return <p className="text-sm text-ink-secondary">Sign in to Yahoo at commish.win in a browser; your Yahoo leagues are then here too.</p>;
    if (!relayConfigured) return <p className="text-sm text-ink-secondary">Yahoo isn&rsquo;t available in this build.</p>;
    return <YahooSignIn signedIn={signedIn} />;
  }
  return (
    <>
      <p className="text-xs text-ink-secondary">Paste a league&rsquo;s link to add it.</p>
      <AddByLink placeholder={LINK_EXAMPLE[site] ?? ""} onAdded={onAdded} />
      {site === "espn" ? (
        <div className="flex flex-col gap-2 border-t border-grid pt-3">
          <h4 className="text-xs font-bold uppercase tracking-wide text-ink-muted">Private league? Your ESPN login</h4>
          <EspnLogin saved={signedIn} />
        </div>
      ) : null}
    </>
  );
}

/** Adds a league on another site by its link — this season's where the link doesn't say which (see getCurrentSeason). */
function AddByLink({ placeholder, onAdded }: { placeholder: string; onAdded: () => void }) {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const found = parseLeagueLink(link, await getCurrentSeason());
        if (!found) {
          setError("That's not a league link on ESPN, Yahoo, MyFantasyLeague or Fleaflicker.");
          return;
        }
        setError(null);
        addSiteLeague(found);
        setLink("");
        onAdded();
      }}
    >
      <label className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-medium text-ink-secondary">League link</span>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={placeholder} required className={FIELD} />
      </label>
      <IconButton icon={<PlusCircleIcon />} label="Add league" type="submit" variant="primary" data-sound="toggleOn" />
      {error ? <p className="basis-full text-sm text-status-critical">{error}</p> : null}
    </form>
  );
}

function YahooSignIn({ signedIn }: { signedIn: boolean }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {signedIn ? (
        <>
          <span className="text-status-good">Signed in to Yahoo</span>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/settings/yahoo`} className="font-bold text-ink-primary underline">
            Add my Yahoo leagues
          </a>
          <button type="button" className="text-ink-muted underline" onClick={() => setLogin("yahoo", null)}>
            Sign out of Yahoo
          </button>
        </>
      ) : (
        <button
          type="button"
          className="bg-[var(--map-tag)] px-3 py-1.5 font-medium text-[var(--map-tag-ink)]"
          onClick={async () => {
            const id = await yahooClientId();
            if (!id) {
              setError("Yahoo sign-in isn't set up yet (see docs/league-sites.md).");
              return;
            }
            window.location.href = yahooSignInUrl(id);
          }}
        >
          Sign in to Yahoo
        </button>
      )}
      {error ? <p className="basis-full text-sm text-status-critical">{error}</p> : null}
    </div>
  );
}

function EspnLogin({ saved }: { saved: boolean }) {
  const [s2, setS2] = useState("");
  const [swid, setSwid] = useState("");
  return (
    <form
      className="flex flex-col gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!s2.trim() || !swid.trim()) return;
        setLogin("espn", { s2: s2.trim(), swid: swid.trim() });
        forgetKept();
        setS2("");
        setSwid("");
      }}
    >
      <p className="text-xs text-ink-muted">
        {saved ? <span className="text-status-good">Saved. </span> : null}
        From fantasy.espn.com&rsquo;s cookies, logged in there (your browser&rsquo;s developer tools → Cookies). Kept in this browser, and with your account when you&rsquo;re signed in; sent only to ESPN.
      </p>
      <input value={s2} onChange={(e) => setS2(e.target.value)} placeholder="espn_s2" aria-label="espn_s2" className={FIELD} />
      <input value={swid} onChange={(e) => setSwid(e.target.value)} placeholder="SWID" aria-label="SWID" className={FIELD} />
      <div className="flex gap-3">
        <button type="submit" className="bg-[var(--map-tag)] px-3 py-1.5 font-medium text-[var(--map-tag-ink)] hover:opacity-90">
          Save
        </button>
        {saved ? (
          <button
            type="button"
            className="text-ink-muted underline"
            onClick={() => {
              setLogin("espn", null);
              forgetKept();
            }}
          >
            Remove
          </button>
        ) : null}
      </div>
    </form>
  );
}

function LeagueRow({ league, first, last, onChange }: { league: TrackedLeague; first: boolean; last: boolean; onChange: () => void }) {
  // (Re-read as logins come and go: a Yahoo league turns readable once you're signed in.)
  useLogins();
  const site = siteOf(league.leagueId);
  const readable = leagueReadable(league.leagueId);
  const name = league.nickname ?? (site === "sleeper" ? league.leagueId : `${SITE_LABEL[site]} league`);

  // A league on another site named as the site names it, once it's been read.
  useEffect(() => {
    if (site === "sleeper" || league.nickname || !readable) return;
    let cancelled = false;
    getLeague(league.leagueId)
      .then((l) => {
        if (!cancelled && l?.name) {
          nameLeague(league.leagueId, l.name);
          onChange();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [site, league.leagueId, league.nickname, readable, onChange]);

  const act = (f: () => void) => () => {
    f();
    onChange();
  };

  return (
    <li className="flex flex-col gap-1.5 py-2.5">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex shrink-0 flex-col">
            <IconButton icon={<ChevronUpIcon className="h-4 w-4" />} label={`Move ${name} up`} onClick={act(() => moveLeague(league.leagueId, "up"))} disabled={first} size="sm" variant="bare" />
            <IconButton icon={<ChevronDownIcon className="h-4 w-4" />} label={`Move ${name} down`} onClick={act(() => moveLeague(league.leagueId, "down"))} disabled={last} size="sm" variant="bare" />
          </div>
          <div className={`flex min-w-0 items-center gap-1.5 font-medium transition-opacity ${league.hidden ? "text-ink-muted opacity-50" : "text-ink-primary"}`}>
            <span className="shrink-0 text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">{SITE_LABEL[site]}</span>
            <span className="truncate">{name}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {league.url ? (
            <a href={league.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name} on ${SITE_LABEL[site]}`} title={`Open on ${SITE_LABEL[site]}`} className={LINK_BUTTON}>
              <ExternalLinkIcon />
            </a>
          ) : null}
          {/* The commissioner's mark in a place of its own just before the eye, kept for every league so the marks line up. */}
          <span className="flex h-9 w-9 shrink-0 items-center justify-center">
            {league.isCommish ? <WalkieTalkieIcon className="h-5 w-5 text-status-good" role="img" aria-label="Commissioner" /> : null}
          </span>
          {readable ? (
            <IconButton
              icon={league.hidden ? <EyeOffIcon /> : <EyeIcon />}
              label={league.hidden ? "Show in the app" : "Hide from the app"}
              onClick={act(() => toggleLeagueHidden(league.leagueId))}
              variant="bare"
            />
          ) : (
            <span className="h-9 w-9 shrink-0" />
          )}
        </div>
      </div>
      {site !== "sleeper" ? (
        <div className="flex min-w-0 items-center gap-2 pl-10 text-xs text-ink-muted">
          {readable ? <TeamPicker league={league} onChange={onChange} /> : <span className="font-bold uppercase tracking-wide">Link only{site === "yahoo" ? " · sign in to Yahoo to read it" : ""}</span>}
        </div>
      ) : null}
    </li>
  );
}

/** Which of a league's teams is yours, picked from its teams (until you pick, the one its site says is yours). */
function TeamPicker({ league, onChange }: { league: TrackedLeague; onChange: () => void }) {
  const [teams, setTeams] = useState<{ id: string; name: string; mine: boolean }[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([getLeagueRosters(league.leagueId), getLeagueUsers(league.leagueId)])
      .then(([rosters, users]) => {
        if (cancelled) return;
        const me = myId();
        setTeams(
          rosters.map((r) => {
            const user = users.find((u) => u.user_id === r.owner_id);
            return { id: String(r.roster_id), name: user?.metadata?.team_name || user?.display_name || `Team ${r.roster_id}`, mine: r.owner_id === me };
          })
        );
      })
      .catch(() => !cancelled && setTeams([]));
    return () => {
      cancelled = true;
    };
  }, [league.leagueId, league.myTeam]);

  if (teams === null) return <span>Reading the league…</span>;
  if (teams.length === 0) return <span>Couldn&rsquo;t read this league{siteOf(league.leagueId) === "espn" ? " — if it's private, add your ESPN login (+, below)" : ""}.</span>;
  const value = league.myTeam ?? teams.find((t) => t.mine)?.id ?? "";
  return (
    <label className="flex min-w-0 items-center gap-2">
      <span className="shrink-0">Your team</span>
      <Select
        aria-label="Your team"
        value={value}
        onChange={(v) => {
          setMyTeam(league.leagueId, v || null);
          onChange();
        }}
        options={[{ value: "", label: "Pick yours…" }, ...teams.map((t) => ({ value: t.id, label: t.name }))]}
        className="min-w-0 truncate bg-transparent px-2 py-1 text-xs font-bold text-ink-primary outline-none focus:border-ink-primary"
      />
    </label>
  );
}
