import { describe, expect, it } from "vitest";
import { BOTS, fixedSchedule, intervalInspection, playBot, SHORTEST_PF } from "../src/bots";
import { hashSeed } from "../src/rng";

// Release gate: the game has to teach the P-F lesson. Inspecting faster than the P-F interval must
// beat running to failure and beat replacing on a fixed schedule, on median value over 100 fixed seeds.
describe("P-F strategies, 100 fixed seeds each", () => {
  const seeds = Array.from({ length: 100 }, (_, i) => hashSeed(`fixwindow:gate:${i}`));
  const median = (xs: number[]) => {
    const v = [...xs].sort((a, b) => a - b);
    return (v[49]! + v[50]!) / 2;
  };
  const value = (bot: Parameters<typeof playBot>[1]) => median(seeds.map((s) => playBot(s, bot).value));

  const inspection = value(intervalInspection(4));
  const runToFailure = value(BOTS.failureOnly);
  const schedules = [8, 10, 12, 15, 20, 25].map((p) => value(fixedSchedule(p)));

  it("inspects every bay more often than the shortest P-F interval", () => {
    expect(4).toBeLessThan(SHORTEST_PF);
  });
  it("interval inspection beats run to failure", () => {
    expect(inspection).toBeGreaterThan(runToFailure);
  });
  it("interval inspection beats every fixed replacement schedule tried", () => {
    for (const s of schedules) expect(inspection).toBeGreaterThan(s);
  });
});
