import test from "node:test";
import assert from "node:assert/strict";
import { decideSyncAction, mergeFirstSync } from "./supabase-sync";

test("no account row yet pushes local up, seeding the account for the first time", () => {
  assert.equal(decideSyncAction({ lastLocalWriteAt: 0, lastSyncedAt: 0 }, null), "push");
});

test("remote newer than anything this browser has written pulls the remote copy", () => {
  const local = { lastLocalWriteAt: 100, lastSyncedAt: 100 };
  assert.equal(decideSyncAction(local, 200), "pull");
});

test("unsynced local changes newer than the account's copy push local up", () => {
  const local = { lastLocalWriteAt: 200, lastSyncedAt: 100 };
  assert.equal(decideSyncAction(local, 100), "push");
});

test("already in sync with the account does nothing", () => {
  const local = { lastLocalWriteAt: 100, lastSyncedAt: 150 };
  assert.equal(decideSyncAction(local, 150), "noop");
});

test("a remote exactly as old as this browser's last write favors the local copy, not a wasted pull", () => {
  const local = { lastLocalWriteAt: 100, lastSyncedAt: 100 };
  assert.equal(decideSyncAction(local, 100), "noop");
});

const league = (leagueId: string) => ({ leagueId, isCommish: false });

test("a device's first sync keeps the account's leagues and adds this device's others after them", () => {
  const merged = mergeFirstSync(
    { config: { sleeperUsername: "acct", sleeperUserId: "1", leagues: [league("a"), league("b")] }, theme: "system" },
    { config: { sleeperUsername: "here", sleeperUserId: "2", leagues: [league("b"), league("espn:c")] }, theme: "dark" }
  );
  const config = merged.config as { sleeperUsername: string; leagues: { leagueId: string }[] };
  assert.deepEqual(config.leagues.map((l) => l.leagueId), ["a", "b", "espn:c"]);
  assert.equal(config.sleeperUsername, "acct");
  // The account's look left at "system": this device's pinned one kept.
  assert.equal(merged.theme, "dark");
});

test("a device's first sync takes this device's Sleeper username when the account has none", () => {
  const merged = mergeFirstSync(
    { config: { sleeperUsername: null, sleeperUserId: null, leagues: [] }, playerMarks: { p1: "up" } },
    { config: { sleeperUsername: "here", sleeperUserId: "2", leagues: [league("x")] }, playerMarks: { p2: "down" } }
  );
  const config = merged.config as { sleeperUsername: string; sleeperUserId: string; leagues: { leagueId: string }[] };
  assert.equal(config.sleeperUsername, "here");
  assert.equal(config.sleeperUserId, "2");
  assert.deepEqual(config.leagues.map((l) => l.leagueId), ["x"]);
  assert.deepEqual(merged.playerMarks, { p2: "down", p1: "up" });
});

test("a device's first sync keeps the account's Values page filters, or this device's where the account has none", () => {
  const config = { sleeperUsername: null, sleeperUserId: null, leagues: [] };
  const mine = { listType: "fantasy", hidden: { pos: ["RB"] } };
  const theirs = { listType: "dynasty", ranges: { ppg: { min: 15, max: null } } };
  assert.deepEqual(mergeFirstSync({ config, valuesView: theirs }, { config, valuesView: mine }).valuesView, theirs);
  assert.deepEqual(mergeFirstSync({ config }, { config, valuesView: mine }).valuesView, mine);
});

test("a device's first sync keeps the account's logins for other sites, and adds the ones it had for sites the account hadn't", () => {
  const remote = { config: { leagues: [] }, siteLogins: { espn: { s2: "account-s2", swid: "{A}" } } };
  const local = {
    config: { leagues: [] },
    siteLogins: { espn: { s2: "device-s2", swid: "{D}" }, yahoo: { accessToken: "t", refreshToken: "r", expiresAt: 1 } },
  };
  const merged = mergeFirstSync(remote, local);
  assert.deepEqual(merged.siteLogins, { espn: { s2: "account-s2", swid: "{A}" }, yahoo: { accessToken: "t", refreshToken: "r", expiresAt: 1 } });
});
