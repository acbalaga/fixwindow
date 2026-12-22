/**
 * The plant in 3D: places each machine inside its tap area, turns simulation state into motion,
 * smoke, leaks and light, and walks the technician down the aisle. It reads the game and never changes it.
 */
import { Gfx, chain, groundAt, move, mul, rgb, scale, turn, type Camera, type Draw, type Mat, type Mesh, type V3 } from "./gl";
import { ground, HUB, lampDome, MODELS, puddle, screenBar, technician, TURBINES, turbineRotor, turbineTower, yard, type MachineModel } from "./models";
import { cardHeight, COLORS, type Fx, type Layout } from "./render";
import { physicalSign, PLANT, VISIBLE_P, type Game, type Kind, type Visible } from "./sim";

const PITCH = 0.62;
const SUN: V3 = (() => {
  const v = [-0.55, 0.78, 0.5];
  const l = Math.hypot(...v);
  return v.map((k) => k / l) as V3;
})();
const FOG: V3 = [0.012, 0.016, 0.022];
const AMBER = rgb(COLORS.amber);
const RED = rgb(COLORS.red);
const IDLE: V3 = [0.62, 0.7, 0.74];

interface Loaded {
  model: MachineModel;
  body: Mesh;
  rotors: Mesh[];
  guard: Mesh | null;
}
interface Slot {
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
  s: number;
  m: Mat;
  /** Rotor speed, 0..1, easing towards its target like a real shaft. */
  speed: number;
  angle: number;
  shown: Visible | null;
  /** Seconds owed to each emitter. */
  due: number;
  /** Size of the spill under the machine, 0..1. */
  spill: number;
}
interface Bit {
  p: V3;
  v: V3;
  age: number;
  life: number;
  size: number;
  grow: number;
  col: V3;
  alpha: number;
  kind: "smoke" | "spark" | "drip";
}

/** Render scale and shadows, best first. A slow phone steps down until it keeps up. */
const QUALITY = [
  { scale: 1, shadows: true },
  { scale: 0.75, shadows: true },
  { scale: 0.6, shadows: false },
  { scale: 0.4, shadows: false },
];

export class Scene {
  private meshes = new Map<Kind, Loaded>();
  private cam: Camera = { w: 1, h: 1, cx: 0.5, f: 1, dist: 1, pitch: PITCH };
  private slots: Slot[] = [];
  private floor: Mesh | null = null;
  private yardMesh: Mesh;
  private towerMesh: Mesh;
  private rotorMesh: Mesh;
  private lamp: Mesh;
  private bar: Mesh;
  private disc: Mesh;
  private tech: Record<"torso" | "arm" | "leg" | "wrench" | "scanner", Mesh>;
  private bits: Bit[] = [];
  private lastNow = 0;
  private yardZ = 0;
  private focus = { z: 0, r: 8 };
  private walker = { x: 0, z: 0, yaw: 0, stride: 0, speed: 0, kneel: 0, placed: false };
  private dpr = 1;
  private level = 0;
  private slowFor = 0;
  private wind = 0;
  private sparkDue = 0;

  /** Builds the models a few at a time, so the page stays responsive while the plant loads. */
  static async create(canvas: HTMLCanvasElement): Promise<Scene | null> {
    const g = Gfx.create(canvas);
    if (!g) return null;
    const pause = () => new Promise((r) => setTimeout(r, 0));
    await pause();
    const s = new Scene(canvas, g);
    for (const kind of PLANT) {
      await pause();
      s.load(kind);
    }
    await pause();
    return s;
  }
  /** No GPU, or one that needed the lowest quality: the menu shows a still plant to leave the processor alone. */
  get struggling(): boolean {
    return this.level === QUALITY.length - 1;
  }

  private constructor(
    private canvas: HTMLCanvasElement,
    private g: Gfx,
  ) {
    if (g.software) this.level = QUALITY.length - 1;
    this.yardMesh = g.mesh(yard());
    this.towerMesh = g.mesh(turbineTower());
    this.rotorMesh = g.mesh(turbineRotor());
    this.lamp = g.mesh(lampDome());
    this.bar = g.mesh(screenBar());
    this.disc = g.mesh(puddle());
    const t = technician();
    this.tech = { torso: g.mesh(t.torso), arm: g.mesh(t.arm), leg: g.mesh(t.leg), wrench: g.mesh(t.wrench), scanner: g.mesh(t.scanner) };
  }

  private load(kind: Kind): Loaded {
    let l = this.meshes.get(kind);
    if (!l) {
      const model = MODELS[kind]();
      l = { model, body: this.g.mesh(model.body), rotors: model.rotors.map((r) => this.g.mesh(r.geo)), guard: model.guard ? this.g.mesh(model.guard) : null };
      this.meshes.set(kind, l);
    }
    return l;
  }

  /** Fit the camera and the floor plan to the screen, so each machine stands in its own tap area. */
  place(l: Layout, kinds: Kind[], width: number, height: number, dpr: number): void {
    this.dpr = Math.min(2, Math.max(1, dpr));
    const first = l.bays[0]!;
    const ch = l.cards ? cardHeight(first) : 0;
    const room = first.h - ch;
    const ppu = Math.min((first.w * 0.86) / 2.8, room / 2.3);
    const cam: Camera = { w: width, h: height, cx: l.cx, f: height * 2.6, dist: (height * 2.6) / ppu, pitch: PITCH };
    // Hold the machines at the wanted size where they stand, not at the middle of the screen.
    const mid = (first.y + l.bays[l.bays.length - 1]!.y + first.h) / 2;
    cam.dist *= ppu / groundAt(cam, l.cx, mid).ppu;
    this.cam = cam;

    const old = this.slots;
    const foot = (r: { y: number; h: number }) => r.y + r.h - ch - 0.62 * ppu;
    this.slots = kinds.map((kind, i) => {
      const r = l.bays[i]!;
      const at = groundAt(cam, r.x + r.w / 2, foot(r));
      const side = Math.sign(r.x + r.w / 2 - l.cx);
      // Both columns run straight up the yard; perspective narrows them with distance.
      const x = l.bays.length === 1 ? 0 : side * Math.abs(groundAt(cam, r.x + r.w / 2 + side * 5, mid).x);
      const yaw = l.bays.length === 1 ? 0.42 : -side * 0.42;
      const keep = old[i]?.kind === kind && old.length === kinds.length ? old[i]! : null;
      return {
        kind, x, z: at.z, yaw, s: 1,
        m: chain(move(x, 0, at.z), turn("y", yaw)),
        speed: keep?.speed ?? 1, angle: keep?.angle ?? i * 1.7, shown: keep?.shown ?? null, due: 0, spill: keep?.spill ?? 0,
      };
    });
    for (const s of this.slots) this.load(s.kind);
    const zs = this.slots.map((s) => s.z);
    const [near, far] = [Math.max(...zs), Math.min(...zs)];
    this.yardZ = far - 1.5;
    this.focus = { z: (near + far) / 2 - 1.2, r: Math.min(16, Math.max(5.5, (near - far) / 2 + 4, Math.abs(this.slots[0]!.x) + 3)) };
    if (this.floor) this.g.free(this.floor);
    this.floor = this.g.mesh(ground(this.slots, this.aisle, near + 3, far - 1.6));
    this.walker.placed = false;
    this.applyQuality();
  }

  private get aisle(): number {
    return this.slots.length === 1 ? 0 : 0.5;
  }

  private applyQuality(): void {
    const q = QUALITY[this.level]!;
    this.g.shadows = q.shadows;
    const s = this.dpr * q.scale;
    const [w, h] = [Math.round(this.cam.w * s), Math.round(this.cam.h * s)];
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** Drop effects and transitions, for a fresh shift. */
  reset(): void {
    this.bits = [];
    this.walker.placed = false;
    for (const s of this.slots) Object.assign(s, { shown: null, spill: 0, speed: 1 });
  }

  /** Set when even the lowest quality runs so slowly that the game clock would slip (under 4 frames a second). */
  tooSlow = false;

  /** Step quality down after a second and a half under 25 frames a second. */
  private watchPace(dt: number): void {
    this.slowFor = dt > 0.04 ? this.slowFor + dt : Math.max(0, this.slowFor - dt * 2);
    if (this.slowFor > 1.5 && this.level < QUALITY.length - 1) {
      this.level++;
      this.slowFor = 0;
      this.applyQuality();
    } else if (this.slowFor > 4 && dt > 0.25) this.tooSlow = true;
  }

  draw(game: Game, now: number, fx: Fx): void {
    if (this.g.gl.isContextLost() || !this.slots.length || !this.floor) return;
    const raw = Math.max(0, now - this.lastNow);
    const dt = Math.min(0.1, raw);
    this.lastNow = now;
    // Longer gaps are a hidden tab or a pause, not a slow phone.
    if (raw < 2) this.watchPace(raw);
    const still = fx.reducedMotion;
    const time = still ? 0.4 : now;
    this.wind = 0.22 + 0.1 * Math.sin(now * 0.3);

    const draws: Draw[] = [
      { mesh: this.floor, m: move(0, 0, 0), noShadow: true },
      { mesh: this.yardMesh, m: move(0, 0, this.yardZ), glow: 0.5 },
    ];
    TURBINES.forEach((t, k) => {
      const m = move(t[0], 0, t[2] + this.yardZ);
      draws.push({ mesh: this.towerMesh, m, noShadow: true });
      draws.push({ mesh: this.rotorMesh, m: chain(m, move(0, HUB, 0.3), turn("z", -(still ? k : now * (0.75 + k * 0.06)) - k)), noShadow: true });
    });
    const lit: number[] = [];

    this.slots.forEach((s, i) => this.drawMachine(game, s, i, dt, now, time, fx, draws, lit));
    if (this.slots.length > 1) this.drawTech(game, dt, now, still, draws);

    this.stepBits(dt);
    const pts: number[] = [];
    for (const b of this.bits) {
      const a = b.age / b.life;
      if (b.kind === "spark") {
        // Three points along the path read as a streak.
        for (const k of [0, 0.012, 0.024]) pts.push(b.p[0] - b.v[0] * k, b.p[1] - b.v[1] * k, b.p[2] - b.v[2] * k, b.size, ...(b.col.map((c) => c * (1 - a) * 1.4) as V3), 0);
      } else {
        const fade = b.kind === "drip" ? b.alpha : b.alpha * Math.min(1, a * 6) * (1 - a) ** 1.3;
        pts.push(b.p[0], b.p[1], b.p[2], b.size + b.grow * Math.sqrt(a), b.col[0] * fade, b.col[1] * fade, b.col[2] * fade, fade);
      }
    }
    pts.push(...lit);
    this.g.render(this.cam, draws, pts, SUN, this.focus, FOG);
  }

  private drawMachine(game: Game, s: Slot, i: number, dt: number, now: number, time: number, fx: Fx, draws: Draw[], lit: number[]): void {
    const { model, body, rotors, guard } = this.load(s.kind);
    const m = game.machines[i]!;
    const v = game.visible(i);
    const still = fx.reducedMotion;
    const sign = v === "clear" || v === "loud";
    // How strong the visible fault is: it builds from the first warning to breakdown. A false alarm stays mild.
    const k = !sign ? 0 : m.defect ? clamp((m.d - VISIBLE_P) / (1 - VISIBLE_P), 0, 1) * 0.85 + 0.15 : 0.3;
    const phys = physicalSign(m);
    const at = (p: V3): V3 => {
      const q = s.m;
      return [q[0]! * p[0] + q[8]! * p[2] + q[12]!, p[1] + q[13]!, q[2]! * p[0] + q[10]! * p[2] + q[14]!];
    };

    if (s.shown !== v) {
      if (s.shown !== null && v === "broken" && !still) this.burst(at(model.spark), at(model.smoke), s.kind);
      if (s.shown === "repair") s.spill = 0;
      s.shown = v;
    }

    // Shafts coast down and run up. A failed gearbox or pump seizes; a fan wheel spins on for longer.
    const running = v !== "broken" && v !== "repair";
    const tau = running ? 0.45 : v === "broken" ? (s.kind === "gearbox" ? 0.07 : s.kind === "pump" ? 0.18 : 0.8) : 0.3;
    s.speed += ((running ? 1 : 0) - s.speed) * (1 - Math.exp(-dt / tau));
    // A worn machine hunts around its speed.
    const hunt = sign && !still ? 1 - 0.22 * k * (0.5 + 0.5 * Math.sin(now * 5.3 + i)) : 1;
    s.angle += dt * s.speed * hunt * (still ? 0.4 : 1);

    // Vibration: small at the warning, hard to miss near failure, and a jolt when a neighbour breaks.
    let shake: Mat | null = null;
    const jolt = Math.max(0, 1 - (now - (fx.jolt[i] ?? -9)) / 0.5) ** 2;
    const rotating = s.kind === "pump" || s.kind === "fan" || s.kind === "gearbox";
    const amp = still ? 0 : (sign ? k * k * (rotating ? 0.03 : 0.01) : 0) * s.speed + jolt * 0.06;
    if (amp > 0.0004) shake = chain(move(Math.sin(now * 71 + i) * amp, Math.abs(Math.sin(now * 53 + i)) * amp * 0.5, Math.cos(now * 63) * amp * 0.6), turn("z", Math.sin(now * 67) * amp * 0.5));
    const root = shake ? mul(s.m, shake) : s.m;

    const scorch: Draw["tint"] = v === "broken" || (v === "repair" && m.repairTotal > 4.9) ? [0.07, 0.07, 0.08, 0.62] : undefined;
    let hot: Draw["hot"];
    if (s.kind === "transformer" && phys > 0) hot = [...at([-0.3, 0.42, 0.33]), (0.35 + 1 * phys) * (still ? 1 : 0.85 + 0.15 * Math.sin(now * 2.5))];
    else if (s.kind === "inverter" && phys > 0) hot = [...at([-0.45, 1.36, 0.15]), 0.3 + 0.6 * phys];
    else if (s.kind === "gearbox" && sign && m.mode === "sensor") hot = [...at([0.1, 1.1, 0.25]), k * 0.55];
    else if (s.kind === "pump" && sign && m.mode === "sensor") hot = [...at([0.2, 0.55, 0.1]), k * k * 0.8];
    draws.push({ mesh: body, m: root, tint: scorch, hot });

    model.rotors.forEach((r, n) => {
      // An unbalanced fan or worn coupling runs visibly off centre.
      const off = sign && rotating ? k * (s.kind === "fan" ? 0.05 : 0.018) : 0;
      const a = s.angle * r.speed + (r.phase ?? 0);
      const w: V3 = r.axis === "x" ? [0, Math.cos(a) * off, Math.sin(a) * off] : [Math.cos(a) * off, Math.sin(a) * off, 0];
      draws.push({ mesh: rotors[n]!, m: chain(root, move(r.at[0] + w[0], r.at[1] + w[1], r.at[2] + w[2]), turn(r.axis, a)), tint: scorch, hot });
    });
    if (guard) {
      // A loose guard hangs crooked and chatters against its ring.
      let gm = root;
      if (phys > 0) {
        const j = still ? 0.6 : 0.5 + 0.5 * Math.sin(now * 44) * Math.sin(now * 7.3);
        const tilt = (0.05 + 0.16 * phys) * (0.7 + 0.3 * j);
        gm = chain(root, move(0, 0.92, 0), turn("z", tilt), move(j * phys * 0.03, -0.92 - phys * 0.05, 0.02 + j * phys * 0.06));
      }
      draws.push({ mesh: guard, m: gm, tint: scorch });
    }
    if (s.kind === "inverter") {
      let level = v === "broken" ? 0 : 0.82 * s.speed + 0.02 * Math.sin(time * 3);
      if (sign) level = 0.8 - 0.3 * k + (still ? 0 : 0.1 * (1 + k) * Math.sin(now * (5 + 8 * k)) - (Math.sin(now * 31) > 0.95 - 0.3 * k ? 0.25 * k : 0));
      if (level > 0.02) draws.push({ mesh: this.bar, m: chain(root, move(-0.18, 0.94, 0.37), scale(0.3 * clamp(level, 0.02, 1), 0.08, 0.008)), glow: 0.45, noShadow: true });
    }

    // Warning lamp. It blinks faster as the fault grows.
    const lampCol = v === "broken" ? RED : sign || v === "repair" ? AMBER : IDLE;
    let glow = v === "healthy" || v === "faint" ? 0.28 : 1;
    if (sign) glow = 0.2 + 0.8 * (Math.sin(now * (3 + 11 * k)) > -0.1 ? 1 : 0);
    else if (v === "broken") glow = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(now * 7));
    draws.push({ mesh: this.lamp, m: mul(root, move(...model.lamp)), tint: [...lampCol, 1], glow });
    const lp = at([model.lamp[0], model.lamp[1] + 0.08, model.lamp[2]]);
    const g = glow * (v === "healthy" || v === "faint" ? 0.5 : 0.8);
    lit.push(lp[0], lp[1], lp[2], 0.16, lampCol[0], lampCol[1], lampCol[2], 1, lp[0], lp[1], lp[2], 0.75 * (0.5 + glow * 0.5), lampCol[0] * g, lampCol[1] * g, lampCol[2] * g, 0);

    this.emit(s, at, model, v, k, phys, m.mode === "physical", sign, i, dt, now, still, lit);

    if (s.spill > 0.01) {
      const p = at([model.leak[0], 0, model.leak[2] + 0.12]);
      const r = 0.12 + 0.46 * Math.sqrt(s.spill);
      const oil = s.kind === "gearbox";
      draws.push({ mesh: this.disc, m: chain(move(p[0], 0.105, p[2]), scale(r, 1, r * 0.72)), tint: oil ? [0.2, 0.12, 0.05, 1] : [0.27, 0.4, 0.48, 1], noShadow: true });
    }
  }

  private emit(s: Slot, at: (p: V3) => V3, model: MachineModel, v: Visible, k: number, phys: number, physical: boolean, sign: boolean, i: number, dt: number, now: number, still: boolean, lit: number[]): void {
    const wet = s.kind === "pump" || s.kind === "gearbox";
    if (wet && phys > 0) s.spill += (phys - s.spill) * (1 - Math.exp(-dt * 1.5));
    // What rises: grey smoke from a wreck, a pale haze off a hot gearbox, smoke from electrical faults.
    let rate = 0;
    let dark = 0.6;
    let alpha = 0.3;
    let from = model.smoke;
    if (v === "broken") [rate, dark, alpha] = [16, 0.42, 0.5];
    else if (s.kind === "inverter" && phys > 0) [rate, dark, alpha] = [7 + 8 * phys, 0.66, 0.34 + 0.3 * phys];
    else if (sign && !physical && s.kind === "gearbox") [rate, dark, alpha] = [4 + 9 * k, 0.8, 0.12 + 0.2 * k];
    else if (sign && !physical && s.kind === "transformer" && v === "loud") [rate, dark, alpha] = [9, 0.45, 0.35];
    else if (sign && !physical && s.kind === "inverter" && v === "loud") [rate, dark, alpha] = [7, 0.55, 0.3];
    else if (sign && !physical && s.kind === "pump") [rate, dark, alpha, from] = [3 + 8 * k, 0.75, 0.1 + 0.2 * k, [0.2, 0.62, 0]];
    if (still) {
      // Reduced motion: a still plume and a hanging drip say the same thing.
      if (rate > 0) for (let n = 0; n < 4; n++) {
        const p = at([from[0] + n * 0.05, from[1] + n * 0.2, from[2]]);
        const a = alpha * (1 - n * 0.2);
        lit.push(p[0], p[1], p[2], 0.25 + n * 0.12, dark * a, dark * a, dark * a, a);
      }
      if (wet && phys > 0) {
        const p = at(model.leak);
        lit.push(p[0], p[1], p[2], 0.09, 0.5, 0.6, 0.7, 0.9);
      }
    } else {
      s.due += dt * rate;
      while (s.due > 1) {
        s.due--;
        const p = at([from[0] + rnd(0.12), from[1], from[2] + rnd(0.1)]);
        const heavy = v === "broken";
        this.bits.push({ p, v: [rnd(0.12), (heavy ? 0.75 : 0.5) + Math.random() * 0.25, rnd(0.08)], age: 0, life: heavy ? 1.9 : 1.2, size: heavy ? 0.2 : 0.1, grow: heavy ? 0.75 : 0.4, col: [dark, dark, dark * 1.04], alpha, kind: "smoke" });
      }
      if (wet && phys > 0 && Math.random() < dt * (3 + 12 * phys)) {
        const oil = s.kind === "gearbox";
        this.bits.push({ p: at([model.leak[0] + rnd(0.02), model.leak[1], model.leak[2]]), v: [0, 0, 0], age: 0, life: 1, size: 0.055 + 0.03 * phys, grow: 0, col: oil ? [0.62, 0.4, 0.12] : [0.62, 0.8, 0.92], alpha: 0.95, kind: "drip" });
      }
      // Partial discharge at a bushing: short jagged arcs, more often as insulation gives way.
      if (sign && !physical && s.kind === "transformer" && Math.sin(now * 37 + i) > 0.75 - 0.9 * k) {
        const p = at(model.spark);
        const q = at([0, 1.4, 0.12]);
        for (let n = 0; n <= 14; n++) {
          const t = n / 14;
          const j = Math.sin(t * Math.PI) * 0.1;
          lit.push(p[0] + (q[0] - p[0]) * t + rnd(j), p[1] + Math.sin(t * Math.PI) * 0.14 + rnd(j), p[2] + (q[2] - p[2]) * t, n % 7 ? 0.05 : 0.3, 0.55, 0.7, 1, 0);
        }
      }
      // Metal on metal just before a rotating machine lets go.
      if (sign && !physical && k > 0.75 && (s.kind === "pump" || s.kind === "gearbox" || s.kind === "fan") && Math.random() < dt * 14) this.spark(at(model.spark), 1);
    }
  }

  private spark(p: V3, n: number, force = 1): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.6) * force;
      this.bits.push({ p: [...p], v: [Math.cos(a) * sp, (0.8 + Math.random() * 1.8) * force, Math.sin(a) * sp * 0.6 + 0.4], age: 0, life: 0.4 + Math.random() * 0.5, size: 0.045, grow: 0, col: [1, 0.62 + Math.random() * 0.25, 0.25], alpha: 1, kind: "spark" });
    }
  }
  private burst(p: V3, smoke: V3, kind: Kind): void {
    this.spark(p, kind === "fan" ? 18 : 30, 1.3);
    for (let k = 0; k < 9; k++) this.bits.push({ p: [smoke[0] + rnd(0.2), smoke[1] - 0.2, smoke[2] + rnd(0.2)], v: [rnd(0.7), 0.6 + Math.random() * 0.8, rnd(0.5)], age: 0, life: 1.4, size: 0.3, grow: 0.9, col: [0.2, 0.2, 0.21], alpha: 0.6, kind: "smoke" });
  }

  private stepBits(dt: number): void {
    for (const b of this.bits) {
      b.age += dt;
      if (b.kind === "smoke") {
        // Smoke slows as it rises and leans with the wind.
        b.v[1] *= 1 - dt * 0.6;
        b.v[0] += (this.wind - b.v[0]) * dt * 1.2;
      } else {
        b.v[1] -= dt * (b.kind === "drip" ? 5 : 6.5);
        if (b.p[1] < 0.03 && b.v[1] < 0) {
          if (b.kind === "drip") b.age = b.life;
          b.v[1] *= -0.35;
          b.v[0] *= 0.6;
          b.v[2] *= 0.6;
        }
      }
      for (const k of [0, 1, 2] as const) b.p[k] += b.v[k] * dt;
    }
    this.bits = this.bits.filter((b) => b.age < b.life).slice(-420);
  }

  private drawTech(game: Game, dt: number, now: number, still: boolean, draws: Draw[]): void {
    const w = this.walker;
    const lo = Math.floor(game.techPos);
    const hi = Math.min(this.slots.length - 1, lo + 1);
    const f = game.techPos - lo;
    const job = game.job;
    const busy = job?.stage === "work";
    const slot = job ? this.slots[job.bay]! : null;
    const side = slot ? Math.sign(slot.x) : 0;
    // Beside the machine while working on it, otherwise on the walkway.
    const tx = busy && slot ? slot.x - side * 1.28 : 0;
    const tz = busy && slot ? slot.z + 0.75 : this.slots[lo]!.z * (1 - f) + this.slots[hi]!.z * f + 0.6;
    if (!w.placed || still) [w.x, w.z, w.placed] = [tx, tz, true];
    const [px, pz] = [w.x, w.z];
    const ease = 1 - Math.exp(-dt * 9);
    w.x += (tx - w.x) * ease;
    w.z += (tz - w.z) * ease;
    const v = dt > 0 ? Math.hypot(w.x - px, w.z - pz) / dt : 0;
    w.speed += (v - w.speed) * Math.min(1, dt * 14);
    const moving = clamp(w.speed / 1.6, 0, 1);
    // Feet follow the ground covered, so the stride never slides.
    w.stride += clamp(w.speed, 0, 6) * dt * 3.4;
    const face = moving > 0.25 ? Math.atan2(w.x - px, w.z - pz) : slot && busy ? Math.atan2(slot.x - w.x, slot.z - w.z) : 0;
    const diff = Math.atan2(Math.sin(face - w.yaw), Math.cos(face - w.yaw));
    w.yaw += diff * Math.min(1, dt * 14);
    const atWork = busy && moving < 0.5;
    const fixing = atWork && job.type === "fix";
    w.kneel += ((fixing ? 1 : 0) - w.kneel) * Math.min(1, dt * 10);

    const swing = Math.sin(w.stride) * 0.75 * moving;
    const bob = Math.abs(Math.cos(w.stride)) * 0.035 * moving;
    const breathe = still ? 0 : Math.sin(now * 2) * 0.004;
    const kn = w.kneel;
    const root = chain(move(w.x, 0.012, w.z), turn("y", w.yaw), scale(1.02));
    const hips = chain(root, move(0, bob + breathe - kn * 0.2, 0), turn("x", 0.16 * moving + 0.22 * kn));
    draws.push({ mesh: this.tech.torso, m: hips });
    const legs = [swing - kn * 1.15, -swing + kn * 0.75];
    legs.forEach((a, n) => draws.push({ mesh: this.tech.leg, m: chain(root, move(n ? 0.085 : -0.085, 0.53 + bob - kn * 0.2, 0), turn("x", a), scale(1, 1 - kn * 0.28, 1)) }));
    const work = still ? 0 : Math.sin(now * 11);
    const right = fixing ? -1.15 + work * 0.38 : atWork ? -1.35 : swing;
    const left = fixing ? -0.95 - work * 0.12 : atWork ? -0.35 : -swing;
    const shoulder = (n: number, a: number) => chain(hips, move(n * 0.185, 0.84, 0), turn("z", n * 0.1), turn("x", a));
    draws.push({ mesh: this.tech.arm, m: shoulder(-1, left) });
    const hand = shoulder(1, right);
    draws.push({ mesh: this.tech.arm, m: hand });
    if (fixing) draws.push({ mesh: this.tech.wrench, m: hand });
    else if (atWork) draws.push({ mesh: this.tech.scanner, m: hand, glow: 0.8 });
    if (fixing && !still) {
      this.sparkDue -= dt;
      if (this.sparkDue < 0) {
        this.sparkDue = 0.16;
        const reach: V3 = [w.x + Math.sin(w.yaw) * 0.5, 0.55, w.z + Math.cos(w.yaw) * 0.5];
        this.spark(reach, 2, 0.6);
      }
    }
  }
}

function rnd(r: number): number {
  return (Math.random() - 0.5) * 2 * r;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
