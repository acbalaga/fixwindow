/**
 * "Shift zero": a scripted lesson on three bays. Each rule is learned by doing it:
 * fix too early, fix in the window, watch a breakdown, then scan and catch one early.
 */
import { Game, type GameEvent, type JobType } from "./sim";

interface Step {
  text: string;
  point: number | null;
  allow: { bay: number; type: JobType } | null;
  /** Called once when the step starts. */
  enter?: (g: Game) => void;
  /** Move on when this event shows up. */
  until?: (ev: GameEvent) => boolean;
  /** Or move on after this many seconds. */
  after?: number;
}

const STEPS: Step[] = [
  {
    text: "This pump is fine: its reading on the right is flat along the bottom. Tap it to fix it anyway.",
    point: 0,
    allow: { bay: 0, type: "fix" },
    until: (e) => e.type === "fix",
  },
  { text: "Too early. It was fine, and you threw away a good bearing.", point: null, allow: null, after: 3 },
  {
    text: "Now its reading has crossed the amber line and it says WARNING. Tap it.",
    point: 0,
    allow: { bay: 0, type: "fix" },
    enter: (g) => g.setDefect(0, 0.45, 0.7),
    until: (e) => e.type === "fix",
  },
  { text: "Good catch. You fixed it inside the window.", point: null, allow: null, after: 3 },
  {
    text: "Watch the middle pump. Its reading climbs past amber, then red, and then it breaks. Leave it alone.",
    point: 1,
    allow: null,
    enter: (g) => g.setDefect(1, 0.3),
    until: (e) => e.type === "breakdown",
  },
  {
    text: "Breakdown. Tap to repair it. Repairs after a breakdown take longer, and it shook the machines next to it.",
    point: 1,
    allow: { bay: 1, type: "fix" },
    until: (e) => e.type === "restart" && e.bay === 1,
  },
  {
    text: "The gearbox reading is creeping up, but there's no warning yet. Press and hold the gearbox to scan it.",
    point: 2,
    allow: { bay: 2, type: "inspect" },
    enter: (g) => g.setDefect(2, 0.2, 0.33),
    until: (e) => e.type === "inspect",
  },
  {
    text: "The scan found it early. Tap the gearbox to fix it now.",
    point: 2,
    allow: { bay: 2, type: "fix" },
    until: (e) => e.type === "fix",
  },
  { text: "Early catch. At 40 parts, that is the cheapest fix there is.", point: null, allow: null, after: 2.5 },
  {
    text: "The pump reads flat, but it's dripping underneath. Some faults show on the machine before the sensors catch them. Press and hold the pump to scan it.",
    point: 0,
    allow: { bay: 0, type: "inspect" },
    enter: (g) => g.setDefect(0, 0.32, 0.36, "physical"),
    until: (e) => e.type === "inspect",
  },
  {
    text: "The scan confirms the leak. Tap the pump to fix it.",
    point: 0,
    allow: { bay: 0, type: "fix" },
    until: (e) => e.type === "fix",
  },
  { text: "Early catch again. Watch the lines and the machines, scan what looks off, and fix it before the warning.", point: null, allow: null, after: 3 },
];

export class Tutorial {
  readonly game = new Game(1, { kinds: ["pump", "pump", "gearbox"], scripted: true, falseAlarms: false, inducedDefects: false, duration: 600 });
  private index = 0;
  private stepStart = 0;
  done = false;

  constructor() {
    STEPS[0]!.enter?.(this.game);
  }

  get step(): Step {
    return STEPS[Math.min(this.index, STEPS.length - 1)]!;
  }

  get text(): string {
    return this.step.text;
  }

  get point(): number | null {
    return this.step.point;
  }

  locked(bay: number): boolean {
    const a = this.step.allow;
    return a ? a.bay !== bay : this.step.point !== bay;
  }

  allows(bay: number, type: JobType): boolean {
    const a = this.step.allow;
    return !!a && a.bay === bay && a.type === type && this.game.job === null && this.game.queue === null;
  }

  /** Feed each step's events; returns true when the step changed. */
  update(events: GameEvent[]): boolean {
    if (this.done) return false;
    const s = this.step;
    const timeUp = s.after !== undefined && this.game.t - this.stepStart >= s.after && this.game.job === null;
    const hit = s.until ? events.some(s.until) : false;
    if (!timeUp && !hit) return false;
    this.index++;
    this.stepStart = this.game.t;
    if (this.index >= STEPS.length) {
      this.done = true;
      return true;
    }
    this.step.enter?.(this.game);
    return true;
  }
}
