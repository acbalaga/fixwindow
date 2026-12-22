/**
 * Fix Window simulation. Pure and deterministic: no DOM, no clock, no Math.random.
 * Same seed and the same commands on the same steps give the same shift, on every device.
 *
 * Every machine follows a P-F curve:
 *   healthy life (hidden)  ->  defect starts (inspect-P)  ->  visible P  ->  loud signs  ->  F (breakdown)
 * A defect's progress `d` runs from 0 at inspect-P to 1 at F.
 */
import { mulberry32, range, type Rng } from "./rng";

export const STEP = 1 / 60;
export const SHIFT_SECONDS = 90;
export const OUTPUT_PER_SECOND = 10;

/** Share of the window at which signs become visible to the eye, and at which they turn loud. */
export const VISIBLE_P = 0.4;
export const LOUD_P = 0.8;

export const INSPECT_SECONDS = 0.5;
export const REVEAL_SECONDS = 4;
export const WALK_BAYS_PER_SECOND = 8;
export const INDUCED_DEFECT_CHANCE = 0.15;

export const SHOCK_SECONDS = 6;
export const SHOCK_FACTOR = 2;
export const ESCALATE_SECONDS = 8;
export const TRIP_COUNT = 3;

export const FALSE_ALARM_FROM = 30;
export const FALSE_ALARM_GAP = 20;
export const FALSE_ALARM_SECONDS = 8;

/** Condition monitoring: every machine streams one reading, sampled ten times a second. */
export const TREND_EVERY_STEPS = 6;
export const TREND_SAMPLES = 60;
export const TREND_BASE = 0.14;
export const TREND_GAIN = 0.76;
export const TREND_NOISE = 0.06;
/** Share of faults the sensors miss early: they show on the machine itself (a leak, sparks, smoke,
 *  a wobble) and only reach the reading late. */
export const PHYSICAL_SHARE = 0.35;
/** Fault progress where a physical sign starts to show on the machine. */
export const PHYSICAL_FROM = 0.15;
/** Fault progress where a physical fault finally reaches the reading. */
export const PHYSICAL_SENSED = 0.55;

export type FaultMode = "sensor" | "physical";

/** How strongly a fault shows on the machine itself, 0..1. Sensor faults show nothing early. */
export function physicalSign(m: { defect: boolean; broken: boolean; repairing: boolean; d: number; mode: FaultMode }): number {
  if (!m.defect || m.broken || m.repairing || m.mode !== "physical") return 0;
  return Math.max(0, Math.min(1, (m.d - PHYSICAL_FROM) / (1 - PHYSICAL_FROM)));
}

/** The reading a fault of progress d produces, before sensor noise. 0..1. */
export function trendLevel(d: number): number {
  return TREND_BASE + TREND_GAIN * Math.pow(d, 1.3);
}

export type Kind = "pump" | "fan" | "gearbox" | "transformer" | "inverter";

export interface MachineSpec {
  kind: Kind;
  label: string;
  wearsBy: string;
  /** Inspect-P to F, in wear seconds, before phase scaling. */
  window: number;
  /** What its condition-monitoring trend shows. */
  reads: string;
}

export const MACHINES: Record<Kind, MachineSpec> = {
  pump: { kind: "pump", label: "Pump", wearsBy: "bearing wear", window: 10, reads: "Vibration" },
  fan: { kind: "fan", label: "Fan", wearsBy: "blade imbalance", window: 14, reads: "Vibration" },
  gearbox: { kind: "gearbox", label: "Gearbox", wearsBy: "gear tooth wear", window: 8, reads: "Oil temp" },
  transformer: { kind: "transformer", label: "Transformer", wearsBy: "insulation breakdown", window: 7, reads: "Gas in oil" },
  inverter: { kind: "inverter", label: "Inverter", wearsBy: "capacitor ageing", window: 10, reads: "Ripple" },
};

export const PLANT: Kind[] = ["pump", "fan", "gearbox", "transformer", "inverter"];

export type Outcome = "early" | "good" | "close" | "tooEarly" | "breakdown";

export const OUTCOMES: Record<Outcome, { label: string; down: number; parts: number }> = {
  early: { label: "Early catch", down: 1.5, parts: 40 },
  good: { label: "Good catch", down: 1.5, parts: 60 },
  close: { label: "Close call", down: 3, parts: 120 },
  tooEarly: { label: "Too early", down: 1.5, parts: 60 },
  breakdown: { label: "Breakdown", down: 5, parts: 300 },
};

/** What a player can see on a bay. "faint" only shows during an inspection. */
export type Visible = "healthy" | "faint" | "clear" | "loud" | "broken" | "repair";

export interface Phase {
  name: string;
  from: number;
  wear: number;
  windowScale: number;
  life: [number, number];
}

export const PHASES: Phase[] = [
  { name: "Warm-up", from: 0, wear: 1.0, windowScale: 1, life: [14, 35] },
  { name: "Rush", from: 30, wear: 1.3, windowScale: 1, life: [15, 34] },
  { name: "Ageing plant", from: 60, wear: 1.6, windowScale: 0.75, life: [12, 28] },
];

export function phaseAt(t: number): Phase {
  let p = PHASES[0]!;
  for (const ph of PHASES) if (t >= ph.from) p = ph;
  return p;
}

export interface Machine {
  spec: MachineSpec;
  /** Wear seconds of healthy life left before a defect starts. */
  life: number;
  defect: boolean;
  /** Defect progress, 0 at inspect-P, 1 at F. */
  d: number;
  /** Wear seconds this defect takes from inspect-P to F. */
  win: number;
  broken: boolean;
  brokenAt: number;
  escalated: boolean;
  repairing: boolean;
  repairLeft: number;
  repairTotal: number;
  falseAlarmUntil: number;
  revealUntil: number;
  /** Whether this fault shows in the reading early or only on the machine. */
  mode: FaultMode;
  /** What the last scan found, shown while the result is up. */
  finding: "fault" | "healthy" | "glitch";
  shockUntil: number;
  /** Wear seconds run since the last fresh start, for "life used". */
  age: number;
  /** Tutorial only: progress is held at this value (life stops too). */
  hold: number | null;
  /** The repair under way was too early and slipped in a new defect. */
  induced: boolean;
  /** Last TREND_SAMPLES readings, oldest first, each 0..1. 0 while stopped. */
  trend: number[];
  rng: Rng;
}

export type JobType = "fix" | "inspect";
export interface Job {
  bay: number;
  type: JobType;
  stage: "walk" | "work";
  left: number;
  outcome?: Outcome;
}

export interface FixRecord {
  t: number;
  bay: number;
  kind: Kind;
  outcome: Outcome;
  /** Where on the curve it landed: 0 new, 0.45 inspect-P, 1 F. */
  curveX: number;
  /** Share of the part's life used before replacement. */
  lifeUsed: number;
}

export type GameEvent =
  | { type: "fix"; bay: number; outcome: Outcome; parts: number; induced: boolean }
  | { type: "inspect"; bay: number; finding: "fault" | "healthy" | "glitch" }
  | { type: "breakdown"; bay: number }
  | { type: "shock"; bay: number }
  | { type: "restart"; bay: number }
  | { type: "queued"; bay: number; job: JobType }
  | { type: "cancelled"; bay: number }
  | { type: "trip" }
  | { type: "end" };

export interface RunSummary {
  value: number;
  output: number;
  parts: number;
  /** 0..100 */
  uptime: number;
  breakdowns: number;
  /** 0..100, average over replaced parts. */
  lifeUsed: number;
  outcomes: Outcome[];
  fixes: FixRecord[];
  tripped: boolean;
  seconds: number;
}

export interface GameOptions {
  kinds?: Kind[];
  duration?: number;
  falseAlarms?: boolean;
  inducedDefects?: boolean;
  /** Tutorial: machines never age on their own. */
  scripted?: boolean;
}

export class Game {
  readonly machines: Machine[];
  readonly duration: number;
  t = 0;
  output = 0;
  parts = 0;
  upSeconds = 0;
  ended = false;
  tripped = false;
  fixes: FixRecord[] = [];
  /** Technician position along the rail, in bays (0 = top bay). */
  techPos: number;
  job: Job | null = null;
  queue: Job | null = null;
  private nextFalseAlarm: number;
  private steps = 0;
  private readonly noiseSeed: number;
  private readonly alarmRng: Rng;
  private readonly opts: Required<GameOptions>;

  constructor(seed: number, options: GameOptions = {}) {
    this.opts = {
      kinds: options.kinds ?? PLANT,
      duration: options.duration ?? SHIFT_SECONDS,
      falseAlarms: options.falseAlarms ?? true,
      inducedDefects: options.inducedDefects ?? true,
      scripted: options.scripted ?? false,
    };
    this.duration = this.opts.duration;
    this.alarmRng = mulberry32(seed ^ 0x51ed270b);
    this.noiseSeed = (seed ^ 0x2c1b3c6d) >>> 0;
    this.nextFalseAlarm = FALSE_ALARM_FROM + range(this.alarmRng, 0, 8);
    this.techPos = (this.opts.kinds.length - 1) / 2;
    this.machines = this.opts.kinds.map((kind, i) => {
      const rng = mulberry32((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
      const m: Machine = {
        spec: MACHINES[kind],
        life: 0,
        defect: false,
        d: 0,
        win: MACHINES[kind].window,
        broken: false,
        brokenAt: 0,
        escalated: false,
        repairing: false,
        repairLeft: 0,
        repairTotal: 1,
        falseAlarmUntil: 0,
        revealUntil: 0,
        finding: "healthy",
        mode: "sensor",
        shockUntil: 0,
        age: 0,
        hold: null,
        trend: Array.from({ length: TREND_SAMPLES }, (_, k) => TREND_BASE + noise(this.noiseSeed, i, k - TREND_SAMPLES)),
        induced: false,
        rng,
      };
      // First lives skew long (square root), so the warm-up starts calm.
      m.life = this.opts.scripted ? Infinity : 10 + 25 * Math.sqrt(rng());
      return m;
    });
  }

  get bays(): number {
    return this.machines.length;
  }
  get remaining(): number {
    return Math.max(0, this.duration - this.t);
  }
  get value(): number {
    return Math.floor(this.output + 1e-6) - this.parts;
  }
  get phase(): Phase {
    return phaseAt(this.t);
  }

  /** What the player sees on a bay right now. */
  visible(i: number): Visible {
    const m = this.machines[i]!;
    if (m.repairing) return "repair";
    if (m.broken) return "broken";
    if (m.defect) {
      if (m.d >= LOUD_P) return "loud";
      if (m.d >= VISIBLE_P) return "clear";
      return this.revealed(i) ? "faint" : "healthy";
    }
    if (this.t < m.falseAlarmUntil) return "clear";
    return "healthy";
  }

  revealed(i: number): boolean {
    return this.t < this.machines[i]!.revealUntil;
  }

  running(i: number): boolean {
    const m = this.machines[i]!;
    return !m.broken && !m.repairing;
  }

  /** Bay the technician is working on or walking to, if any. */
  get target(): number | null {
    return this.job ? this.job.bay : null;
  }

  /** Tap: send the technician to fix a bay. Tapping the queued bay again cancels it. */
  tap(bay: number): GameEvent[] {
    return this.command(bay, "fix");
  }

  /** Press and hold: inspect a bay. */
  inspect(bay: number): GameEvent[] {
    return this.command(bay, "inspect");
  }

  private command(bay: number, type: JobType): GameEvent[] {
    if (this.ended || bay < 0 || bay >= this.bays) return [];
    const m = this.machines[bay]!;
    if (m.repairing) return [];
    if (this.job && this.job.bay === bay && this.job.type === type) return [];
    if (this.queue && this.queue.bay === bay && this.queue.type === type) {
      this.queue = null;
      return [{ type: "cancelled", bay }];
    }
    const job: Job = { bay, type, stage: "walk", left: 0 };
    if (!this.job) {
      this.job = job;
      return [];
    }
    this.queue = job;
    return [{ type: "queued", bay, job: type }];
  }

  step(): GameEvent[] {
    if (this.ended) return [];
    const events: GameEvent[] = [];
    const dt = STEP;
    const phase = this.phase;

    this.stepTechnician(dt, events);

    for (let i = 0; i < this.bays; i++) {
      const m = this.machines[i]!;
      if (m.repairing) continue;
      if (m.broken) {
        if (!m.escalated && this.t - m.brokenAt >= ESCALATE_SECONDS) {
          m.escalated = true;
          this.shockNeighbours(i, events);
        }
        continue;
      }
      this.output += OUTPUT_PER_SECOND * dt;
      this.upSeconds += dt;
      if (m.hold !== null && !m.defect) continue;
      // Wear speed shortens healthy life; a defect runs at its own pace (the window shrinks
      // only by the phase's windowScale). A shock speeds up both.
      const shock = this.t < m.shockUntil ? SHOCK_FACTOR : 1;
      const rate = phase.wear * shock;
      if (!m.defect) {
        m.life -= rate * dt;
        m.age += rate * dt;
        if (m.life <= 0) {
          // Warm-up rule: at most one machine warning at a time.
          if (phase === PHASES[0] && this.machines.some((o, j) => j !== i && (o.defect || o.broken))) {
            m.life += 2;
          } else {
            m.defect = true;
            m.d = 0;
            m.mode = m.rng() < PHYSICAL_SHARE ? "physical" : "sensor";
            m.win = m.spec.window * phase.windowScale;
            m.falseAlarmUntil = 0;
          }
        }
        continue;
      }
      m.age += shock * dt;
      m.d += (shock * dt) / m.win;
      if (m.hold !== null && m.d > m.hold) m.d = m.hold;
      if (m.d >= 1) {
        m.d = 1;
        m.broken = true;
        m.brokenAt = this.t;
        m.escalated = false;
        // A breakdown's cost lands when it happens (secondary damage), not when someone gets to it.
        this.parts += OUTCOMES.breakdown.parts;
        this.fixes.push({ t: this.t, bay: i, kind: m.spec.kind, outcome: "breakdown", curveX: 1, lifeUsed: 1 });
        events.push({ type: "breakdown", bay: i });
        this.shockNeighbours(i, events);
      }
    }

    this.stepFalseAlarms();

    this.steps++;
    if (this.steps % TREND_EVERY_STEPS === 0) this.sampleTrends();

    this.t += dt;
    if (this.machines.filter((m) => m.broken).length >= TRIP_COUNT) {
      this.ended = true;
      this.tripped = true;
      events.push({ type: "trip" }, { type: "end" });
    } else if (this.t >= this.duration - 1e-9) {
      this.ended = true;
      events.push({ type: "end" });
    }
    return events;
  }

  private stepTechnician(dt: number, events: GameEvent[]): void {
    let budget = dt;
    while (budget > 0 && (this.job || this.queue)) {
      if (!this.job) {
        this.job = this.queue;
        this.queue = null;
        continue;
      }
      const job = this.job;
      if (job.stage === "walk") {
        const dist = job.bay - this.techPos;
        const move = WALK_BAYS_PER_SECOND * budget;
        if (Math.abs(dist) > move) {
          this.techPos += Math.sign(dist) * move;
          budget = 0;
          break;
        }
        budget -= Math.abs(dist) / WALK_BAYS_PER_SECOND;
        this.techPos = job.bay;
        this.arrive(job, events);
        continue;
      }
      const used = Math.min(budget, job.left);
      job.left -= used;
      if (job.type === "fix") this.machines[job.bay]!.repairLeft = job.left;
      budget -= used;
      if (job.left <= 1e-9) this.finish(job, events);
    }
  }

  private arrive(job: Job, events: GameEvent[]): void {
    const m = this.machines[job.bay]!;
    job.stage = "work";
    if (m.repairing) {
      this.job = null;
      return;
    }
    if (job.type === "inspect") {
      job.left = INSPECT_SECONDS;
      return;
    }
    const outcome: Outcome = m.broken ? "breakdown" : !m.defect ? "tooEarly" : m.d < VISIBLE_P ? "early" : m.d < LOUD_P ? "good" : "close";
    const spec = OUTCOMES[outcome];
    job.outcome = outcome;
    job.left = spec.down;
    if (outcome !== "breakdown") this.parts += spec.parts;
    m.repairing = true;
    m.repairLeft = spec.down;
    m.repairTotal = spec.down;
    if (outcome !== "breakdown") {
      const curveX = m.defect ? 0.45 + 0.55 * m.d : 0.45 * Math.min(1, m.age / Math.max(0.001, m.age + m.life));
      const remaining = m.defect ? (1 - m.d) * m.win : m.life + m.spec.window * this.phase.windowScale;
      const lifeUsed = m.age / Math.max(0.001, m.age + remaining);
      this.fixes.push({ t: this.t, bay: job.bay, kind: m.spec.kind, outcome, curveX, lifeUsed });
    }
    const induced = outcome === "tooEarly" && this.opts.inducedDefects && m.rng() < INDUCED_DEFECT_CHANCE;
    m.induced = induced;
    events.push({ type: "fix", bay: job.bay, outcome, parts: outcome === "breakdown" ? 0 : spec.parts, induced });
  }

  private finish(job: Job, events: GameEvent[]): void {
    const m = this.machines[job.bay]!;
    this.job = null;
    if (job.type === "inspect") {
      m.revealUntil = this.t + REVEAL_SECONDS;
      let finding: "fault" | "healthy" | "glitch" = m.defect || m.broken ? "fault" : "healthy";
      if (!m.defect && this.t < m.falseAlarmUntil) {
        m.falseAlarmUntil = 0;
        finding = "glitch";
      }
      m.finding = finding;
      events.push({ type: "inspect", bay: job.bay, finding });
      return;
    }
    const induced = m.induced;
    m.induced = false;
    m.repairing = false;
    m.broken = false;
    m.defect = false;
    m.d = 0;
    m.age = 0;
    m.falseAlarmUntil = 0;
    m.shockUntil = 0;
    // An old scan result no longer describes the rebuilt machine.
    m.revealUntil = 0;
    if (this.opts.scripted) m.life = Infinity;
    else if (induced) m.life = range(m.rng, 2, 5);
    else {
      const [lo, hi] = this.phase.life;
      m.life = range(m.rng, lo, hi);
    }
    events.push({ type: "restart", bay: job.bay });
  }

  private shockNeighbours(i: number, events: GameEvent[]): void {
    for (const j of [i - 1, i + 1]) {
      const n = this.machines[j];
      if (!n || n.repairing || n.broken) continue;
      n.shockUntil = this.t + SHOCK_SECONDS;
      if (n.defect && n.d >= VISIBLE_P) n.d = Math.max(n.d, LOUD_P);
      events.push({ type: "shock", bay: j });
    }
  }

  /** One reading per machine. A false alarm is an alarm-circuit glitch, so the trend stays flat. */
  private sampleTrends(): void {
    const tick = this.steps / TREND_EVERY_STEPS;
    for (let i = 0; i < this.bays; i++) {
      const m = this.machines[i]!;
      const sensed = !m.defect ? -1 : m.mode === "sensor" ? m.d : m.d < PHYSICAL_SENSED ? -1 : (m.d - PHYSICAL_SENSED) / (1 - PHYSICAL_SENSED);
      const level = m.repairing || m.broken ? 0 : (sensed >= 0 ? trendLevel(sensed) : TREND_BASE) + noise(this.noiseSeed, i, tick);
      m.trend.push(Math.min(1, Math.max(0, level)));
      if (m.trend.length > TREND_SAMPLES) m.trend.shift();
    }
  }

  private stepFalseAlarms(): void {
    if (!this.opts.falseAlarms || this.opts.scripted || this.t < this.nextFalseAlarm) return;
    const candidates = this.machines
      .map((m, i) => ({ m, i }))
      .filter(({ m, i }) => !m.defect && !m.broken && !m.repairing && this.target !== i && this.t >= m.falseAlarmUntil);
    const pick = candidates[Math.floor(this.alarmRng() * candidates.length)];
    if (pick) pick.m.falseAlarmUntil = this.t + FALSE_ALARM_SECONDS;
    this.nextFalseAlarm = this.t + FALSE_ALARM_GAP + range(this.alarmRng, 0, 6);
  }

  // ---- tutorial controls ----

  /** Start a defect on a bay at progress d, optionally holding it there. */
  setDefect(bay: number, d: number, hold: number | null = null, mode: FaultMode = "sensor"): void {
    const m = this.machines[bay]!;
    m.defect = true;
    m.mode = mode;
    m.d = d;
    m.win = m.spec.window;
    m.hold = hold;
  }

  /** Lessons only: show a machine at one point of its life. null is healthy, 1 is broken down. */
  pose(bay: number, d: number | null, mode: FaultMode = "sensor"): void {
    const m = this.machines[bay]!;
    if (m.broken !== (d !== null && d >= 1)) m.brokenAt = this.t;
    m.broken = d !== null && d >= 1;
    m.defect = d !== null;
    m.d = d ?? 0;
    m.mode = mode;
    m.hold = m.d;
  }

  setHold(bay: number, hold: number | null): void {
    this.machines[bay]!.hold = hold;
  }

  summary(): RunSummary {
    const n = this.fixes.length;
    const lifeUsed = n ? (100 * this.fixes.reduce((s, f) => s + f.lifeUsed, 0)) / n : 0;
    return {
      value: this.value,
      output: Math.floor(this.output + 1e-6),
      parts: this.parts,
      uptime: Math.round((100 * this.upSeconds) / (this.bays * this.duration)),
      breakdowns: this.fixes.filter((f) => f.outcome === "breakdown").length,
      lifeUsed: Math.round(lifeUsed),
      outcomes: this.fixes.map((f) => f.outcome),
      fixes: this.fixes.slice(),
      tripped: this.tripped,
      seconds: Math.min(this.duration, Math.round(this.t * 10) / 10),
    };
  }
}

/** Sensor noise in [-TREND_NOISE, TREND_NOISE], fixed by seed, bay and sample, independent of play. */
function noise(seed: number, bay: number, tick: number): number {
  let h = Math.imul(seed ^ Math.imul(bay + 1, 0x85ebca6b), 0xc2b2ae35) ^ Math.imul(tick + 0x9e37, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  const u = (h >>> 0) / 4294967296;
  // Sum of two for a softer, more sensor-like spread.
  let k = Math.imul(h ^ (h >>> 16), 0x297a2d39);
  k ^= k >>> 15;
  const v = (k >>> 0) / 4294967296;
  return (u + v - 1) * TREND_NOISE;
}
