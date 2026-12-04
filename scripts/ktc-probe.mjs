// A one-off look at a saved KeepTradeCut page (see .github/workflows/ktc-probe.yml): where its player data is now.
import { readFileSync } from "node:fs";
const file = process.argv[2];
const html = readFileSync(file, "utf8");
console.log(`\n===== ${file}: ${html.length} chars`);
console.log("title:", (html.match(/<title>([^<]*)/) ?? [])[1]);
const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
console.log(`scripts: ${scripts.length}`);
for (const [, attrs, body] of scripts) {
  if (body.length < 200 && !attrs.includes("src")) continue;
  const names = [...body.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1]).slice(0, 12);
  console.log(`  <script${attrs.slice(0, 80)}> ${body.length} chars; vars: ${names.join(", ")}; playerName×${(body.match(/playerName/g) ?? []).length}`);
}
for (const key of ["playersArray", "playerName", "superflexValues", "oneQBValues", "__NEXT_DATA__", "pd-superflex", "overallValue", "data-player", "playerID"]) {
  const at = html.indexOf(key);
  console.log(`${key}: ${(html.split(key).length - 1)}× ${at >= 0 ? "first at " + at + ": " + JSON.stringify(html.slice(Math.max(0, at - 120), at + 260)) : ""}`);
}
// Rows in the rankings table as HTML, if that's where they are now.
console.log("onePlayer divs:", (html.match(/class="onePlayer/g) ?? []).length, " player-name:", (html.match(/player-name/g) ?? []).length);
if (html.length < 20000) console.log("WHOLE PAGE:\n" + html.slice(0, 6000));
