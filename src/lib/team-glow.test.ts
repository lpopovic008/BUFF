import { test } from "node:test";
import assert from "node:assert/strict";
import { teamGlow, teamSecondary } from "./team-colors";

test("a team's plays glow in its secondary color", () => {
  assert.equal(teamGlow("KC"), teamSecondary("KC"));
  assert.equal(teamGlow("SEA"), teamSecondary("SEA"));
});

test("a black, white or silver secondary gives way to the team's main color", () => {
  // Falcons silver: their red. Jets white: their green. Broncos navy: their orange. Bengals: their orange helmet.
  assert.notEqual(teamGlow("ATL"), teamSecondary("ATL"));
  assert.notEqual(teamGlow("NYJ"), "#ffffff");
  assert.equal(teamGlow("DEN"), "#fb4f14");
  assert.equal(teamGlow("CIN"), "#fb4f14");
  assert.equal(teamGlow("PHI")?.length, 7);
  assert.equal(teamGlow("XYZ"), null);
});
