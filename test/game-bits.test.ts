import { describe, expect, it } from "vitest";
import { BOTS, playBot } from "../src/bots";
import { dayNumber, manilaDate, parseDaily } from "../src/daily";
import { rankFor, RANKS } from "../src/rank";
import { hashSeed } from "../src/rng";
import { shareText } from "../src/share";
import type { RunSummary } from "../src/sim";

describe("daily shift", () => {
  it("uses the Manila calendar day", () => {
    expect(manilaDate(new Date("2026-12-11T16:30:00Z"))).toBe("2026-12-12");
    expect(manilaDate(new Date("2026-12-11T15:59:00Z"))).toBe("2026-12-11");
  });
  it("numbers days from launch", () => {
    expect(dayNumber("2026-12-11")).toBe(1);
    expect(dayNumber("2027-01-01")).toBe(22);
  });
});

describe("share line", () => {
  const run: RunSummary = {
    value: 3140, output: 4000, parts: 860, uptime: 93, breakdowns: 1, lifeUsed: 82,
    outcomes: ["good", "early", "tooEarly", "close", "breakdown"], fixes: [], tripped: false, seconds: 90,
  };
  it("tells the shift in squares with no personal data", () => {
    expect(shareText(12, run)).toBe("Fix Window #12 · 3,140 · Planner\n🟩🟦⬜🟨🟥\nUptime 93% · 1 breakdown");
  });
  it("adds the link and a trip note", () => {
    const text = shareText(3, { ...run, tripped: true, breakdowns: 3 }, "https://fix.acbalaga.dev/");
    expect(text).toContain("3 breakdowns · plant tripped");
    expect(text.endsWith("https://fix.acbalaga.dev/")).toBe(true);
  });
});

describe("ranks", () => {
  it("has five tiers in order", () => {
    expect(RANKS.map((r) => r.name)).toEqual(["Run to failure", "Firefighter", "Scheduler", "Planner", "Reliability lead"]);
    expect(rankFor(-500)).toBe("Run to failure");
    expect(rankFor(5000)).toBe("Reliability lead");
  });
});

// The design rules the score has to teach, checked with scripted players.
describe("tuning targets", () => {
  const seeds = Array.from({ length: 40 }, (_, i) => hashSeed(`fixwindow:target:${i}`));
  const mean = (bot: keyof typeof BOTS) => seeds.reduce((s, seed) => s + playBot(seed, BOTS[bot]).value, 0) / seeds.length;
  const m = { failureOnly: mean("failureOnly"), spammer: mean("spammer"), waiter: mean("waiter"), inspector: mean("inspector"), monitor: mean("monitor") };

  it("timer tapping scores clearly worse than waiting for signs", () => {
    expect(m.spammer).toBeLessThan(m.waiter * 0.7);
  });
  it("fixing only after breakdowns lands in the bottom rank", () => {
    expect(rankFor(m.failureOnly)).toBe("Run to failure");
  });
  it("blind scanning lands near waiting for warnings, so reading the clues is what pays", () => {
    expect(m.inspector).toBeGreaterThan(m.waiter * 0.9);
    expect(m.inspector).toBeLessThan(m.waiter * 1.15);
    expect(m.inspector).toBeLessThan(m.monitor);
  });
  it("watching the trend lines scores best, by a clear margin", () => {
    expect(m.monitor).toBeGreaterThan(m.waiter * 1.08);
    expect(m.monitor).toBeGreaterThan(m.inspector);
    expect(rankFor(m.monitor)).toBe("Reliability lead");
  });
});

describe("saved shift", () => {
  const run = playBot(1, BOTS.monitor);
  it("reads back what the game saved", () => {
    expect(parseDaily(JSON.stringify({ run, final: true }))?.run.value).toBe(run.value);
  });
  it("ignores broken, old or edited records", () => {
    const bad = [null, "", "{oops", "null", "7", "{}", '{"final":true}'];
    for (const b of bad) expect(parseDaily(b)).toBeNull();
    for (const edit of [{ outcomes: undefined }, { outcomes: ["constructor"] }, { outcomes: "good" }, { value: "9999" }, { uptime: null }, { tripped: "no" }])
      expect(parseDaily(JSON.stringify({ run: { ...run, ...edit }, final: true }))).toBeNull();
  });
});
