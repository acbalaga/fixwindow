import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOTS, playBot } from "../src/bots";
import { hashSeed } from "../src/rng";
import { Game, OUTCOMES, OUTPUT_PER_SECOND, SHIFT_SECONDS } from "../src/sim";

describe("score: value is output minus parts, uptime beside it", () => {
  const seeds = Array.from({ length: 20 }, (_, i) => hashSeed(`fixwindow:score:${i}`));

  it("a shift with no breakdowns and no fixes earns full output and 100% uptime", () => {
    const g = new Game(1, { scripted: true });
    while (!g.ended) g.step();
    const r = g.summary();
    expect(r.output).toBe(OUTPUT_PER_SECOND * 5 * SHIFT_SECONDS);
    expect(r.parts).toBe(0);
    expect(r.value).toBe(r.output);
    expect(r.uptime).toBe(100);
  });

  it("value is always output minus parts, and parts are the sum of every fix's cost", () => {
    for (const s of seeds) {
      for (const bot of [BOTS.monitor, BOTS.spammer, BOTS.failureOnly]) {
        const r = playBot(s, bot);
        expect(r.value).toBe(r.output - r.parts);
        expect(r.parts).toBe(r.outcomes.reduce((sum, o) => sum + OUTCOMES[o].parts, 0));
      }
    }
  });

  it("uptime is machine-seconds running over machine-seconds in the shift", () => {
    for (const s of seeds) {
      const r = playBot(s, BOTS.waiter);
      // Each running machine makes OUTPUT_PER_SECOND, so output tracks uptime exactly.
      const fromOutput = (100 * r.output) / (OUTPUT_PER_SECOND * 5 * SHIFT_SECONDS);
      if (!r.tripped) expect(Math.abs(r.uptime - fromOutput)).toBeLessThanOrEqual(0.6);
      expect(r.uptime).toBeGreaterThanOrEqual(0);
      expect(r.uptime).toBeLessThanOrEqual(100);
    }
  });

  it("the HUD and the result screen show uptime next to value", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const hud = html.slice(html.indexOf('id="hud"'), html.indexOf("</header>"));
    expect(hud).toContain('id="value"');
    expect(hud).toContain('id="uptime"');
    const result = html.slice(html.indexOf('id="result"'));
    expect(result.indexOf('id="r-uptime"')).toBeGreaterThan(result.indexOf('id="result-value"'));
  });
});
