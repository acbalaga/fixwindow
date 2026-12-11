// Prints a tuning table: `npm run bots`. Not part of `npm test`.
import { test } from "vitest";
import { BOTS, playBot } from "../src/bots";
import { hashSeed } from "../src/rng";

test("bot table", () => {
  const seeds = Array.from({ length: 200 }, (_, i) => hashSeed(`fixwindow:tune:${i}`));
  const rows: string[] = [];
  for (const [name, bot] of Object.entries(BOTS)) {
    const runs = seeds.map((s) => playBot(s, bot));
    const v = runs.map((r) => r.value).sort((a, b) => a - b);
    const avg = (f: (r: (typeof runs)[number]) => number) => (runs.reduce((s, r) => s + f(r), 0) / runs.length).toFixed(1);
    const count = (o: string) => avg((r) => r.outcomes.filter((x) => x === o).length);
    rows.push(
      [
        name.padEnd(12),
        `value ${avg((r) => r.value).padStart(7)}`,
        `p10 ${String(v[20]).padStart(5)} p50 ${String(v[100]).padStart(5)} p90 ${String(v[180]).padStart(5)}`,
        `up ${avg((r) => r.uptime)}%`,
        `brk ${count("breakdown")} early ${count("early")} good ${count("good")} close ${count("close")} tooEarly ${count("tooEarly")}`,
        `life ${avg((r) => r.lifeUsed)}%`,
        `trip ${runs.filter((r) => r.tripped).length}`,
      ].join(" | "),
    );
  }
  process.stdout.write("\n" + rows.join("\n") + "\n");
});
