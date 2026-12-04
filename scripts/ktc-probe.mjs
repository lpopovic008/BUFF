// A one-off look at KeepTradeCut's data endpoints (see .github/workflows/ktc-probe.yml): what the player pool and
// the bulk histories now look like, for the value scripts.
import { readFileSync } from "node:fs";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const show = (label, v) => console.log(label, typeof v === "string" ? v.slice(0, 1500) : JSON.stringify(v).slice(0, 1500));
const js = readFileSync("probe/dataCache.js", "utf8");
for (const key of ["function ktcFetchPlayerPool", "function ktcDataCacheNetworkFetch", "histories"]) {
  const at = js.indexOf(key);
  show(`--- dataCache ${key}:`, at >= 0 ? js.slice(at, at + 1800) : "(none)");
}
for (const page of ["dynasty", "fantasy"]) {
  const html = await (await fetch(`https://keeptradecut.com/${page}-rankings`, { headers: { "User-Agent": UA, Accept: "text/html" } })).text();
  const pv = (html.match(/playersVersion\s*=\s*'([^']*)'/) ?? [])[1];
  const hv = (html.match(/historiesVersion\s*=\s*'([^']*)'/) ?? [])[1];
  const histVarAt = html.indexOf("var historie");
  show(`=== ${page}: playersVersion=${pv} historiesVersion=${hv}; around 'var historie':`, histVarAt >= 0 ? html.slice(histVarAt, histVarAt + 700) : "(none)");
  for (const [label, url, header] of [
    ["pool", `https://keeptradecut.com/${page}-rankings/player-pool?v=${encodeURIComponent(pv ?? "")}&sr=2`, "X-KTC-Players-Version"],
    ["histories", `https://keeptradecut.com/${page}-rankings/histories?v=${encodeURIComponent(hv ?? "")}&sr=2`, "X-KTC-Histories-Version"],
  ]) {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", Referer: `https://keeptradecut.com/${page}-rankings` } });
    const text = await res.text();
    console.log(`--- ${page} ${label}: ${res.status} ${res.headers.get("content-type")} ${text.length} chars; ${header}=${res.headers.get(header)}`);
    try {
      const data = JSON.parse(text);
      const kind = Array.isArray(data) ? `array of ${data.length}` : `object keys: ${Object.keys(data).slice(0, 20).join(", ")}`;
      console.log("   shape:", kind);
      const first = Array.isArray(data) ? data[0] : data[Object.keys(data)[0]];
      show("   first:", first);
      if (Array.isArray(data)) show("   keys of first:", Object.keys(data[0] ?? {}));
      if (!Array.isArray(data)) for (const k of Object.keys(data).slice(0, 3)) show(`   [${k}]:`, data[k]);
    } catch {
      show("   not JSON:", text);
    }
  }
}
