import { describe, expect, it } from "vitest";
import { progressAt, zoneAt } from "../src/learn";
import { CLUES, fixCost, LESSONS, parseDone, WINDOW_WEEKS, worstWarning } from "../src/lessons";
import { P_X } from "../src/plot";
import { Game, physicalSign, TREND_BASE, TREND_NOISE, VISIBLE_P } from "../src/sim";

describe("lessons", () => {
  it("each has a unique id and exactly one right answer", () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) expect(l.quiz.options.filter((o) => o.right).length, l.id).toBe(1);
  });
  it("puts points of the curve in the zones the game scores", () => {
    expect(zoneAt(progressAt(0.2))).toBe("tooEarly");
    expect(zoneAt(progressAt(P_X))).toBe("early");
    expect(zoneAt(progressAt(0.8))).toBe("good");
    expect(zoneAt(progressAt(0.95))).toBe("close");
    expect(zoneAt(progressAt(1))).toBe("breakdown");
  });
  it("the interval lesson's numbers hold", () => {
    expect(worstWarning(WINDOW_WEEKS / 2)).toBe(WINDOW_WEEKS / 2);
    expect(worstWarning(WINDOW_WEEKS)).toBe(0);
    expect(worstWarning(12)).toBe(0);
    // The quiz: 6 week window, spare takes 3. Only the 2 week check leaves enough.
    expect([6, 4, 2].map((n) => worstWarning(n, 6) >= 3)).toEqual([false, false, true]);
  });
  it("an early catch is the cheapest fix and a breakdown the dearest", () => {
    const costs = (["early", "good", "tooEarly", "close", "breakdown"] as const).map(fixCost);
    expect(Math.min(...costs)).toBe(costs[0]);
    expect(Math.max(...costs)).toBe(costs[4]);
  });
  it("clues appear in order", () => {
    expect(CLUES.map((c) => c.from)).toEqual(CLUES.map((c) => c.from).sort((a, b) => a - b));
  });
  it("saved progress ignores anything it doesn't know", () => {
    expect(parseDone(null)).toEqual([]);
    expect(parseDone("{oops")).toEqual([]);
    expect(parseDone('{"length":3}')).toEqual([]);
    expect(parseDone('["curve","<img>",7,"curve"]')).toEqual(["curve"]);
  });
});

describe("posing a machine for a lesson", () => {
  const run = (g: Game, s: number) => {
    for (let k = 0; k < s * 60; k++) g.step();
  };
  it("holds healthy, faulty and broken for as long as the lesson stays open", () => {
    const g = new Game(7, { kinds: ["pump"], scripted: true, falseAlarms: false, duration: Infinity });
    for (const [d, want] of [[null, "healthy"], [0.5, "clear"], [0.9, "loud"], [1, "broken"], [null, "healthy"]] as const) {
      g.pose(0, d);
      run(g, 20);
      expect(g.visible(0)).toBe(want);
    }
    expect(g.ended).toBe(false);
  });
  it("a fault the sensors miss shows on the machine while the reading stays flat", () => {
    const g = new Game(7, { kinds: ["pump"], scripted: true, falseAlarms: false, duration: Infinity });
    g.pose(0, VISIBLE_P - 0.01, "physical");
    run(g, 10);
    const m = g.machines[0]!;
    expect(physicalSign(m)).toBeGreaterThan(0.2);
    expect(g.visible(0)).toBe("healthy");
    expect(Math.max(...m.trend)).toBeLessThanOrEqual(TREND_BASE + TREND_NOISE);
  });
});
