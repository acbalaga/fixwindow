import { describe, expect, it } from "vitest";
import { Game, LOUD_P, OUTCOMES, REVEAL_SECONDS, SHIFT_SECONDS, STEP, TREND_BASE, physicalSign, trendLevel, type GameEvent } from "../src/sim";

/** Step until a predicate holds or seconds run out, collecting events. */
function run(g: Game, seconds: number, until?: (ev: GameEvent[]) => boolean): GameEvent[] {
  const all: GameEvent[] = [];
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps && !g.ended; i++) {
    const ev = g.step();
    all.push(...ev);
    if (until?.(ev)) break;
  }
  return all;
}
const fixOf = (ev: GameEvent[]) => ev.find((e) => e.type === "fix") as Extract<GameEvent, { type: "fix" }> | undefined;
const scripted = () => new Game(1, { scripted: true, falseAlarms: false, inducedDefects: false });

describe("determinism", () => {
  it("gives the same shift for the same seed and taps", () => {
    const play = () => {
      const g = new Game(42);
      for (let i = 0; !g.ended; i++) {
        if (i % 97 === 0) g.tap(i % 5);
        if (i % 211 === 0) g.inspect((i + 2) % 5);
        g.step();
      }
      return g.summary();
    };
    expect(play()).toEqual(play());
  });

  it("ends the shift at 90 seconds", () => {
    const g = new Game(7);
    const ev = run(g, 200);
    expect(g.ended).toBe(true);
    if (!g.tripped) expect(g.t).toBeCloseTo(SHIFT_SECONDS, 1);
    expect(ev.at(-1)).toEqual({ type: "end" });
  });
});

describe("outcomes on the P-F curve", () => {
  it.each([
    ["healthy", null, "tooEarly"],
    ["faint signs", 0.2, "early"],
    ["clear signs", 0.5, "good"],
    ["loud signs", 0.9, "close"],
  ] as const)("a fix on %s is %s", (_, d, outcome) => {
    const g = scripted();
    if (d !== null) g.setDefect(2, d, d);
    g.tap(2);
    const ev = run(g, 1, (e) => !!fixOf(e));
    expect(fixOf(ev)?.outcome).toBe(outcome);
    expect(g.parts).toBe(OUTCOMES[outcome].parts);
    expect(g.visible(2)).toBe("repair");
    run(g, OUTCOMES[outcome].down + 0.1);
    expect(g.visible(2)).toBe("healthy");
    expect(g.machines[2]!.defect).toBe(false);
  });

  it("charges a breakdown when it happens and shocks the neighbours", () => {
    const g = scripted();
    g.setDefect(1, 0.6); // neighbour above shows a clear sign
    g.setHold(1, 0.6);
    g.setDefect(2, 0.99);
    const ev = run(g, 2, (e) => e.some((x) => x.type === "breakdown"));
    expect(ev.find((e) => e.type === "breakdown")).toEqual({ type: "breakdown", bay: 2 });
    expect(g.parts).toBe(OUTCOMES.breakdown.parts);
    expect(g.visible(2)).toBe("broken");
    expect(g.machines[1]!.d).toBeGreaterThanOrEqual(LOUD_P); // clear jumps to loud
    expect(g.machines[3]!.shockUntil).toBeGreaterThan(g.t);
    expect(g.machines[3]!.defect).toBe(false); // a healthy neighbour is not pushed into a defect
  });

  it("repairs a breakdown in 5 seconds and does not charge parts twice", () => {
    const g = scripted();
    g.setDefect(2, 0.999);
    run(g, 1, (e) => e.some((x) => x.type === "breakdown"));
    g.tap(2);
    const ev = run(g, 1, (e) => !!fixOf(e));
    expect(fixOf(ev)?.outcome).toBe("breakdown");
    expect(g.parts).toBe(OUTCOMES.breakdown.parts);
    run(g, 4.8);
    expect(g.visible(2)).toBe("repair");
    run(g, 0.4);
    expect(g.visible(2)).toBe("healthy");
  });

  it("sends a second shock if a breakdown waits 8 seconds", () => {
    const g = scripted();
    g.setDefect(0, 0.999);
    const ev = run(g, 10);
    expect(ev.filter((e) => e.type === "shock" && e.bay === 1)).toHaveLength(2);
  });

  it("trips the plant when three machines are down at once", () => {
    const g = scripted();
    g.setDefect(0, 0.999);
    g.setDefect(2, 0.999);
    g.setDefect(4, 0.999);
    const ev = run(g, 1);
    expect(g.tripped).toBe(true);
    expect(g.ended).toBe(true);
    expect(ev.some((e) => e.type === "trip")).toBe(true);
  });

  it("earns 10 output per running machine per second", () => {
    const g = scripted();
    run(g, 10);
    expect(g.summary().output).toBeGreaterThanOrEqual(499);
    expect(g.summary().output).toBeLessThanOrEqual(501);
  });
});

describe("inspection", () => {
  it("shows faint signs only while revealed", () => {
    const g = scripted();
    g.setDefect(3, 0.1, 0.1);
    expect(g.visible(3)).toBe("healthy");
    g.inspect(3);
    const ev = run(g, 2, (e) => e.some((x) => x.type === "inspect"));
    expect(ev.find((e) => e.type === "inspect")).toEqual({ type: "inspect", bay: 3, finding: "fault" });
    expect(g.visible(3)).toBe("faint");
    run(g, REVEAL_SECONDS + 0.1);
    expect(g.visible(3)).toBe("healthy");
  });

  it("clears a false alarm and calls it a glitch", () => {
    const g = scripted();
    g.machines[1]!.falseAlarmUntil = 100;
    expect(g.visible(1)).toBe("clear");
    g.inspect(1);
    const ev = run(g, 2, (e) => e.some((x) => x.type === "inspect"));
    expect(ev.find((e) => e.type === "inspect")).toEqual({ type: "inspect", bay: 1, finding: "glitch" });
    expect(g.visible(1)).toBe("healthy");
  });
});

describe("technician", () => {
  it("does one job at a time, queues one, and a second tap cancels the queue", () => {
    const g = scripted();
    g.tap(0);
    expect(g.target).toBe(0);
    expect(g.tap(4)).toEqual([{ type: "queued", bay: 4, job: "fix" }]);
    expect(g.tap(4)).toEqual([{ type: "cancelled", bay: 4 }]);
    expect(g.queue).toBeNull();
    g.tap(3);
    run(g, 2.2); // walk + 1.5 s repair on bay 0
    expect(g.target).toBe(3);
  });

  it("walks to the bay before the repair starts", () => {
    const g = scripted(); // starts in the middle (bay 2)
    g.tap(0);
    const ev = run(g, 0.2);
    expect(fixOf(ev)).toBeUndefined();
    const later = run(g, 0.2);
    expect(fixOf(later)?.bay).toBe(0);
  });
});

describe("induced defects", () => {
  it("sometimes slips a short-lived defect into a too-early fix", () => {
    let induced = 0;
    for (let seed = 0; seed < 60; seed++) {
      const g = new Game(seed, { falseAlarms: false });
      g.tap(2);
      const ev = run(g, 1, (e) => !!fixOf(e));
      if (fixOf(ev)?.induced) {
        induced++;
        run(g, 1.6);
        expect(g.machines[2]!.life).toBeGreaterThan(1.5);
        expect(g.machines[2]!.life).toBeLessThanOrEqual(5);
      }
    }
    expect(induced).toBeGreaterThan(2);
    expect(induced).toBeLessThan(20);
  });
});

describe("condition-monitoring trend", () => {
  it("stays near its baseline while healthy, rises with a fault, and drops to zero while stopped", () => {
    const g = new Game(5, { scripted: true, falseAlarms: false, inducedDefects: false });
    for (let k = 0; k < 120; k++) g.step();
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(Math.abs(avg(g.machines[0]!.trend) - TREND_BASE)).toBeLessThan(0.02);
    g.setDefect(0, 0.6, 0.6);
    for (let k = 0; k < 120; k++) g.step();
    expect(avg(g.machines[0]!.trend.slice(-10))).toBeGreaterThan(trendLevel(0.6) - 0.03);
    g.tap(0);
    for (let k = 0; k < 60; k++) g.step();
    expect(g.machines[0]!.trend.at(-1)).toBe(0);
  });
  it("misses a physical fault early, while the machine itself shows it", () => {
    const g = new Game(5, { scripted: true, falseAlarms: false, inducedDefects: false });
    g.setDefect(0, 0.35, 0.35, "physical");
    for (let k = 0; k < 120; k++) g.step();
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(Math.abs(avg(g.machines[0]!.trend.slice(-10)) - TREND_BASE)).toBeLessThan(0.03);
    expect(physicalSign(g.machines[0]!)).toBeGreaterThan(0.2);
    expect(g.visible(0)).toBe("healthy");
    g.setHold(0, 0.95);
    g.machines[0]!.d = 0.95;
    for (let k = 0; k < 60; k++) g.step();
    expect(avg(g.machines[0]!.trend.slice(-5))).toBeGreaterThan(trendLevel(0.5));
  });
  it("counts down the repair so the bar can fill", () => {
    const g = new Game(5, { scripted: true, falseAlarms: false, inducedDefects: false });
    g.setDefect(2, 0.6, 0.6);
    g.tap(2);
    for (let k = 0; k < 20; k++) g.step();
    const m = g.machines[2]!;
    expect(m.repairing).toBe(true);
    const before = m.repairLeft;
    for (let k = 0; k < 30; k++) g.step();
    expect(m.repairLeft).toBeLessThan(before - 0.4);
  });
  it("is the same for the same seed", () => {
    const a = new Game(9);
    const b = new Game(9);
    for (let k = 0; k < 600; k++) {
      a.step();
      b.step();
    }
    expect(a.machines.map((m) => m.trend)).toEqual(b.machines.map((m) => m.trend));
  });
});
