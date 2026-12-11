// Turns the gate's browser results and Lighthouse runs into GitHub check annotations,
// and fails if a line of the gate fails. Usage: node scripts/gate-report.mjs <results dir>
import { readdirSync, readFileSync } from "node:fs";

const dir = process.argv[2] ?? "test-results/gate";
let failed = false;
const note = (title, msg, bad = false) => {
  console.log(`::${bad ? "error" : "notice"} title=${title}::${msg}`);
  if (bad) failed = true;
};

for (const f of readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("lh-")).sort()) {
  const r = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  if (r.messages.length) note(`Console ${r.project}`, r.messages.slice(0, 5).join(" || ").slice(0, 900));
  note(`Browser ${r.project}`, `console ${r.messages.length} | small targets ${r.small.length} | controls above bottom 60%: ${r.aboveBottom60.length} (${r.aboveBottom60.slice(0, 6).join("; ")})`, r.messages.length > 0 || r.small.length > 0);
}

const runs = readdirSync(dir).filter((f) => /^lh-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
if (runs.length) {
  const pick = (r) => ({
    perf: Math.round(r.categories.performance.score * 100),
    a11y: Math.round(r.categories.accessibility.score * 100),
    lcp: r.audits["largest-contentful-paint"].numericValue / 1000,
  });
  const all = runs.map(pick).sort((a, b) => a.perf - b.perf);
  const mid = all[Math.floor(all.length / 2)];
  const throttle = runs[0].configSettings.throttlingMethod;
  note("Lighthouse mobile", `runs ${all.map((x) => `${x.perf}/${x.a11y}/${x.lcp.toFixed(2)}s`).join(", ")} | median perf ${mid.perf}, a11y ${mid.a11y}, LCP ${mid.lcp.toFixed(2)} s (${throttle}, ${runs[0].configSettings.formFactor})`, mid.perf < 90 || mid.a11y < 90 || mid.lcp >= 2.5);
  for (const [i, r] of runs.entries()) {
    const ms = (id) => Math.round(r.audits[id].numericValue);
    note(`Lighthouse run ${i + 1}`, `FCP ${ms("first-contentful-paint")} ms, SI ${ms("speed-index")} ms, LCP ${ms("largest-contentful-paint")} ms, TBT ${ms("total-blocking-time")} ms, CLS ${r.audits["cumulative-layout-shift"].numericValue.toFixed(3)}, LCP element: ${(r.audits["largest-contentful-paint-element"]?.details?.items?.[0]?.items?.[0]?.node?.snippet ?? "?").slice(0, 120)}`);
  }
  const failedA11y = Object.values(runs[0].audits).filter((a) => a.score !== null && a.score < 1 && runs[0].categories.accessibility.auditRefs.some((ref) => ref.id === a.id));
  if (failedA11y.length) note("Lighthouse a11y audits", failedA11y.map((a) => a.id).join(", "));
}
process.exit(failed ? 1 : 0);
