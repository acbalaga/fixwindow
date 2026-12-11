/**
 * Scripted players for tuning. They see only what a person sees (game.visible, the queue,
 * the technician's target), never the hidden wear, and decide a few times a second.
 */
import { Game, MACHINES, PHASES, STEP, TREND_BASE, trendLevel, type RunSummary, type Visible, physicalSign } from "./sim";

export type Bot = (game: Game, memory: Map<string, number>) => void;

const DECIDE_EVERY = 0.3;

function idle(g: Game): boolean {
  return g.job === null && g.queue === null;
}

/** Bays showing a given sign, most urgent first by bay order. */
function showing(g: Game, ...signs: Visible[]): number[] {
  const out: number[] = [];
  for (const s of signs) for (let i = 0; i < g.bays; i++) if (g.visible(i) === s) out.push(i);
  return out;
}

/** Taps the next machine on a timer, signs or no signs. */
export const spammer: Bot = (g, mem) => {
  const next = mem.get("next") ?? 0;
  if (g.t < (mem.get("at") ?? 0) || !idle(g)) return;
  g.tap(next % g.bays);
  mem.set("next", next + 1);
  mem.set("at", g.t + 2.5);
};

/** Only repairs what has already broken. */
export const failureOnly: Bot = (g) => {
  if (!idle(g)) return;
  const b = showing(g, "broken")[0];
  if (b !== undefined) g.tap(b);
};

/** Waits for a visible sign and fixes the loudest one first. */
export const waiter: Bot = (g) => {
  if (!idle(g)) return;
  const b = showing(g, "loud", "broken", "clear")[0];
  if (b !== undefined) g.tap(b);
};

/** Like the waiter, but inspects when nothing shows and fixes on faint signs. Checks clear signs for false alarms. */
export const inspector: Bot = (g, mem) => {
  if (!idle(g)) return;
  const urgent = showing(g, "loud", "broken")[0];
  if (urgent !== undefined) return void g.tap(urgent);
  const faint = showing(g, "faint")[0];
  if (faint !== undefined) return void g.tap(faint);
  for (const c of showing(g, "clear")) {
    // After 30 s a clear sign may be a false alarm: check it once unless it was just checked.
    if (g.t >= 30 && !g.revealed(c) && g.t - (mem.get(`seen${c}`) ?? -99) > 5) {
      mem.set(`seen${c}`, g.t);
      return void g.inspect(c);
    }
    return void g.tap(c);
  }
  // Nothing showing: scan the bay checked longest ago, at most every 2.5 s.
  if (g.t < (mem.get("scanAt") ?? 0)) return;
  let pick = 0;
  let oldest = Infinity;
  for (let i = 0; i < g.bays; i++) {
    const seen = mem.get(`seen${i}`) ?? -99;
    if (g.visible(i) === "healthy" && seen < oldest) {
      oldest = seen;
      pick = i;
    }
  }
  if (g.t - oldest < 4) return;
  mem.set(`seen${pick}`, g.t);
  mem.set("scanAt", g.t + 2.5);
  g.inspect(pick);
};

/** Average of the last few trend readings, like an operator glancing at the line's right end. */
function recent(g: Game, i: number, n = 8): number {
  const t = g.machines[i]!.trend;
  let sum = 0;
  for (let k = t.length - n; k < t.length; k++) sum += t[k]!;
  return sum / n;
}

/** Watches the trend lines: scans a machine whose reading creeps up, fixes what the scan or a
 *  strong trend confirms, and ignores an alarm whose trend is flat. */
export const monitor: Bot = (g, mem) => {
  if (!idle(g)) return;
  const urgent = showing(g, "loud", "broken")[0];
  if (urgent !== undefined) return void g.tap(urgent);
  const faint = showing(g, "faint")[0];
  if (faint !== undefined) return void g.tap(faint);
  for (const c of showing(g, "clear")) {
    if (recent(g, c) > trendLevel(0.3) || physicalSign(g.machines[c]!) > 0) return void g.tap(c);
  }
  // A leak, sparks, smoke or a wobble on a machine that reads fine: scan it, then fix.
  for (let i = 0; i < g.bays; i++) {
    if (g.visible(i) !== "healthy" || physicalSign(g.machines[i]!) < 0.12) continue;
    if (g.t - (mem.get(`seen${i}`) ?? -99) < 3) continue;
    mem.set(`seen${i}`, g.t);
    return void g.inspect(i);
  }
  // Highest creeping trend among machines that look healthy.
  let pick = -1;
  let best = TREND_BASE + 0.07;
  for (let i = 0; i < g.bays; i++) {
    if (g.visible(i) !== "healthy") continue;
    const r = recent(g, i);
    if (r > best) {
      best = r;
      pick = i;
    }
  }
  if (pick < 0) return;
  if (best > TREND_BASE + 0.16) return void g.tap(pick);
  if (g.t - (mem.get(`seen${pick}`) ?? -99) < 3) return;
  mem.set(`seen${pick}`, g.t);
  g.inspect(pick);
};

// The three maintenance strategies Fred's release gate compares. They are deliberately pure:
// none of them reacts to warnings or trend lines, only to what its own rule allows.

/** The shortest P-F interval in a shift, in seconds: the shortest window in the ageing phase. */
export const SHORTEST_PF = Math.min(...Object.values(MACHINES).map((m) => m.window)) * Math.min(...PHASES.map((p) => p.windowScale));

/** (a) Condition-based: inspects every bay in turn, faster than the shortest P-F interval, and
 *  fixes only what an inspection finds (and anything that has already broken). */
export function intervalInspection(period: number): Bot {
  return (g, mem) => {
    if (!idle(g)) return;
    const broken = showing(g, "broken")[0];
    if (broken !== undefined) return void g.tap(broken);
    for (let i = 0; i < g.bays; i++) {
      const m = g.machines[i]!;
      if (g.revealed(i) && m.finding === "fault" && !m.repairing) return void g.tap(i);
    }
    let pick = -1;
    let oldest = Infinity;
    for (let i = 0; i < g.bays; i++) {
      if (g.visible(i) === "repair") continue;
      const seen = mem.get(`seen${i}`) ?? -99;
      if (seen < oldest) {
        oldest = seen;
        pick = i;
      }
    }
    if (pick < 0 || g.t - oldest < period) return;
    mem.set(`seen${pick}`, g.t);
    g.inspect(pick);
  };
}

/** (c) Time-based: replaces each bay on a fixed schedule whatever its condition, and fixes breakdowns. */
export function fixedSchedule(period: number): Bot {
  return (g, mem) => {
    if (!idle(g)) return;
    const broken = showing(g, "broken")[0];
    if (broken !== undefined) return void g.tap(broken);
    for (let i = 0; i < g.bays; i++) {
      // Staggered start so the bays don't all come due at once.
      const due = mem.get(`due${i}`) ?? (period * (i + 1)) / g.bays;
      if (g.t >= due && g.visible(i) !== "repair") {
        mem.set(`due${i}`, g.t + period);
        return void g.tap(i);
      }
    }
  };
}

/** Does nothing at all. */
export const absent: Bot = () => {};

export const BOTS = { absent, failureOnly, spammer, waiter, inspector, monitor };

export function playBot(seed: number, bot: Bot): RunSummary {
  const g = new Game(seed);
  const mem = new Map<string, number>();
  let nextDecision = 0;
  while (!g.ended) {
    if (g.t >= nextDecision) {
      bot(g, mem);
      nextDecision += DECIDE_EVERY;
    }
    g.step();
  }
  void STEP;
  return g.summary();
}
