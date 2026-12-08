import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LAYOUT,
  extraSectionHeader,
  matchupTitle,
  RECAP_HEADERS,
  sectionTitle,
  DETAIL_FIELD,
  EMPTY_RECAP_MODEL,
  isDetailShown,
  joinRecapModel,
  normalizeLayout,
  parseRecapModel,
  RecapModel,
  recapLayout,
} from "./recap-model";

function sampleModel(overrides: Partial<RecapModel> = {}): RecapModel {
  return {
    ...EMPTY_RECAP_MODEL,
    title: "🚨📋 Week 4 Recap",
    bowlResult: "👑 The Sharks won THE BIJAN BOWL! Congrats to The Sharks!",
    bowlDetail: "What a game — down 20 at half and stormed back.",
    honorableResult: "🏆 The Otters won THE MINNOW BOWL! Congrats to The Otters!",
    honorableDetail: "<Detail>",
    highScorer: "📈 The Sharks outperformed the league this week! He scored a whopping 154.20! The team was led by Ja'Marr Chase and Bijan Robinson! Congrats to The Sharks!",
    highScorerDetail: "<Detail>",
    winners: "🔹The Sharks\n▫️The Otters\n▫️The Minnows",
    lastWeek: "The Sharks\n154.20 ✅\nThe Otters\n120.10 ✅",
    standings: "$140 The Sharks\n$90 The Otters",
    records: "The Sharks 8-2\nThe Otters 6-4\nThe Minnows 2-8",
    upcomingWeek: 5,
    upcomingBowlLines: "THE GATOR BOWL\nThe Sharks vs The Whales\n\nThe Sharks has scored 500.5 which ranks 1st in the league",
    upcomingBowlDetail: "Should be a good one.",
    upcomingHonorableLines: "THE PUDDLE BOWL\nThe Otters vs The Minnows",
    upcomingHonorableDetail: "<Detail>",
    ...overrides,
  };
}

test("joinRecapModel produces the documented section order and blank-line spacing", () => {
  const text = joinRecapModel(sampleModel());
  const lines = text.split("\n");
  assert.equal(lines[0], "🚨📋 Week 4 Recap");
  assert.equal(lines[1], "");
  assert.equal(lines[2], "👑 The Sharks won THE BIJAN BOWL! Congrats to The Sharks!");
  assert.ok(text.includes(RECAP_HEADERS.winners));
  assert.ok(text.includes("UPCOMING WEEK 5:"));
  // The previews end on their own detail: no rallying cry after them.
  assert.ok(!text.includes("WHO WILL PREVAIL?!"));
  assert.ok(!text.includes("Good Luck to All!"));
  assert.ok(text.endsWith("<Detail>"));
});

test("parseRecapModel is the exact inverse of joinRecapModel for a fully-filled model", () => {
  const model = sampleModel();
  const parsed = parseRecapModel(joinRecapModel(model));
  assert.deepEqual(parsed, model);
});

test("parseRecapModel round-trips multi-line detail commentary without losing paragraphs", () => {
  const model = sampleModel({
    bowlDetail: "First paragraph of commentary.\nSecond line, still the same thought.",
  });
  const parsed = parseRecapModel(joinRecapModel(model));
  assert.equal(parsed?.bowlDetail, "First paragraph of commentary.\nSecond line, still the same thought.");
});

test("parseRecapModel round-trips the default placeholder details", () => {
  const model = sampleModel({ bowlDetail: "<Detail>", upcomingHonorableDetail: "<Detail>" });
  const parsed = parseRecapModel(joinRecapModel(model));
  assert.equal(parsed?.bowlDetail, "<Detail>");
  assert.equal(parsed?.upcomingHonorableDetail, "<Detail>");
});

test("parseRecapModel recovers the upcoming week number from the banner line", () => {
  const parsed = parseRecapModel(joinRecapModel(sampleModel({ upcomingWeek: 12 })));
  assert.equal(parsed?.upcomingWeek, 12);
});

test("parseRecapModel returns null for text that doesn't start with the title emoji", () => {
  assert.equal(parseRecapModel("Just some free text, not a recap at all."), null);
});

test("parseRecapModel returns null when a required header line is missing", () => {
  const text = joinRecapModel(sampleModel()).replace(
    RECAP_HEADERS.winners,
    "🤑 Something else entirely:"
  );
  assert.equal(parseRecapModel(text), null);
});

test("parseRecapModel still reads text saved with the previews' old closing lines", () => {
  // As written before the previews lost them: "WHO WILL PREVAIL?!" after the first, "Good Luck to All!" closing it all.
  const model = sampleModel();
  const text = joinRecapModel(model)
    .replace(`${model.upcomingBowlDetail}\n`, `${model.upcomingBowlDetail}\nWHO WILL PREVAIL?!\n`)
    .concat("\nGood Luck to All!");
  const parsed = parseRecapModel(text);
  assert.equal(parsed?.upcomingBowlLines, model.upcomingBowlLines);
  assert.equal(parsed?.upcomingBowlDetail, model.upcomingBowlDetail);
  assert.equal(parsed?.upcomingHonorableLines, model.upcomingHonorableLines);
  assert.equal(parsed?.upcomingHonorableDetail, model.upcomingHonorableDetail);
});

test("parseRecapModel handles an embedded blank line inside the upcoming-matchup preview", () => {
  // formatUpcomingBowlBlock's real shape: name, matchup, a blank, then stat
  // lines — that internal blank must not be mistaken for the section boundary.
  const model = sampleModel({
    upcomingBowlLines: "THE GATOR BOWL\nThe Sharks vs The Whales\n\nStat line one\nStat line two",
  });
  const parsed = parseRecapModel(joinRecapModel(model));
  assert.equal(parsed?.upcomingBowlLines, model.upcomingBowlLines);
  assert.equal(parsed?.upcomingBowlDetail, model.upcomingBowlDetail);
});

test("parseRecapModel returns null on a hand-typed body that doesn't match the house shape", () => {
  assert.equal(parseRecapModel("🚨📋 Week 4 Recap\n\nJust wrote whatever here, no structure."), null);
});

test("joinRecapModel appends a winners/lastWeek/standings detail line only when it has content", () => {
  const withoutDetail = joinRecapModel(sampleModel());
  assert.ok(!withoutDetail.includes("Tight race down the stretch."));

  const withDetail = joinRecapModel(sampleModel({ standingsDetail: "Tight race down the stretch." }));
  assert.ok(withDetail.includes("Tight race down the stretch."));
});

test("isDetailShown defaults to explicit state once set, otherwise to whether the field already has text", () => {
  const empty = sampleModel({ standingsDetail: "" });
  assert.equal(isDetailShown(empty, "standings"), false);

  const withText = sampleModel({ standingsDetail: "Already had commentary before the toggle existed." });
  assert.equal(isDetailShown(withText, "standings"), true);

  const explicitlyClosed = sampleModel({
    standingsDetail: "Still has text",
    detailShown: { standings: false },
  });
  assert.equal(isDetailShown(explicitlyClosed, "standings"), false);

  const explicitlyOpen = sampleModel({ standingsDetail: "", detailShown: { standings: true } });
  assert.equal(isDetailShown(explicitlyOpen, "standings"), true);
});

test("DETAIL_FIELD maps every section to a real RecapModel field", () => {
  for (const key of Object.keys(DETAIL_FIELD) as (keyof typeof DETAIL_FIELD)[]) {
    assert.ok(DETAIL_FIELD[key]! in EMPTY_RECAP_MODEL, `${key} -> ${DETAIL_FIELD[key]}`);
  }
});

test("normalizeLayout drops unknown and repeated sections and keeps next week's previews last", () => {
  assert.deepEqual(normalizeLayout(["upcomingBowl", "records", "nope", "records", "playerOfWeek", "upcomingHonorable"]), [
    "records",
    "playerOfWeek",
    "upcomingBowl",
    "upcomingHonorable",
  ]);
  assert.deepEqual(recapLayout({}), DEFAULT_LAYOUT);
});

test("joinRecapModel follows the recap's own layout, added sections under their own headers", () => {
  const text = joinRecapModel(
    sampleModel({
      layout: ["records", "playerOfWeek", "commishNotes", "bowl", "upcomingHonorable"],
      extra: { playerOfWeek: "Ja'Marr Chase put up 41.20 for The Sharks!", commishNotes: "" },
    })
  );
  const lines = text.split("\n");
  // Records first, then the added section; an empty one (the notes) is left out; then the bowl.
  assert.equal(lines.indexOf(RECAP_HEADERS.records), 2);
  const star = lines.indexOf(extraSectionHeader("playerOfWeek"));
  assert.ok(star > 2);
  assert.equal(lines[star + 1], "Ja'Marr Chase put up 41.20 for The Sharks!");
  assert.ok(!text.includes("Commish Notes"));
  assert.ok(lines.indexOf("👑 The Sharks won THE BIJAN BOWL! Congrats to The Sharks!") > star);
  // Sections left out of the layout are gone, and the upcoming heading comes before the one preview left.
  assert.ok(!text.includes(RECAP_HEADERS.winners));
  assert.ok(lines.indexOf("UPCOMING WEEK 5:") < lines.indexOf(RECAP_HEADERS.upcomingHonorable));
  assert.equal(lines.at(-1), "<Detail>");
});

test("parseRecapModel still reads text saved when the second matchup was the Honorable Mention", () => {
  const text = joinRecapModel(sampleModel()).replace(RECAP_HEADERS.upcomingHonorable, "🥈Honorable Mention:");
  assert.equal(parseRecapModel(text)?.upcomingHonorableLines, sampleModel().upcomingHonorableLines);
});

test("joinRecapModel writes a third Matchup of the Week's result and preview", () => {
  const text = joinRecapModel(
    sampleModel({
      layout: ["bowl", "matchup3", "upcomingBowl", "upcomingMatchup3"],
      more: { 3: { result: "🏅 The Eels won THE TIDE BOWL!", resultDetail: "", lines: "THE REEF BOWL\nThe Eels vs The Crabs", detail: "" } },
    })
  );
  const lines = text.split("\n");
  assert.ok(lines.includes("🏅 The Eels won THE TIDE BOWL!"));
  const header = lines.indexOf(`${matchupTitle(3, true).emoji} Matchup of the Week #3:`);
  assert.ok(header > lines.indexOf("UPCOMING WEEK 5:"));
  assert.equal(lines[header + 2], "The Eels vs The Crabs");
});

test("parseRecapModel still reads text saved under the headers' old emoji", () => {
  const text = joinRecapModel(sampleModel())
    .replace(RECAP_HEADERS.winners, "🤑 Winners this week who will receive commission:")
    .replace(RECAP_HEADERS.lastWeek, "🗓️Last week Results:")
    .replace(RECAP_HEADERS.upcomingBowl, "🥇 Matchup of the Week:");
  assert.deepEqual(parseRecapModel(text), sampleModel());
});

test("a section retitled in the write-up goes by its new title, in the text and everywhere else", () => {
  const model = sampleModel({ titles: { winners: "Payday", records: "  " } });
  assert.deepEqual(sectionTitle(model, "winners"), { emoji: sectionTitle(null, "winners").emoji, label: "Payday" });
  // A blank title is no title: its own.
  assert.equal(sectionTitle(model, "records").label, "Season Standings");
  const lines = joinRecapModel(model).split("\n");
  assert.ok(lines.includes(`${sectionTitle(null, "winners").emoji} Payday:`));
  assert.ok(lines.includes(RECAP_HEADERS.records));
});

test("joinRecapModel reads a model saved before the AI Recap section existed as if that section were empty", () => {
  const old = sampleModel() as Partial<ReturnType<typeof sampleModel>>;
  delete old.aiRecap;
  delete old.aiRecapDetail;
  assert.equal(joinRecapModel(old as ReturnType<typeof sampleModel>), joinRecapModel({ ...sampleModel(), aiRecap: "", aiRecapDetail: "" }));
});
