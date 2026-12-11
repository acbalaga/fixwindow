/**
 * 2D canvas renderer: a control-room view of the plant. Calm grey while healthy; colour only when
 * something is wrong. Every sign is motion or shape first; colour and sound only back it up.
 */
import { LOUD_P, REVEAL_SECONDS as REVEAL, VISIBLE_P, physicalSign, trendLevel, type Game, type Kind, type Visible } from "./sim";

export const COLORS = {
  bg: "#14171b",
  bay: "#1e2227",
  bayLine: "#2f353c",
  ink: "#8b949e",
  inkDim: "#59616a",
  text: "#e4e7ea",
  muted: "#9aa3ad",
  amber: "#f2a33a",
  warm: "#b9773a",
  red: "#ef5350",
  scan: "#6cb6ff",
  early: "#6cb6ff",
  good: "#5fd08a",
  close: "#f5d547",
  too: "#e8eaed",
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  bays: Rect[];
  railX: number;
}

export function layout(width: number, height: number, n: number, top: number, bottom: number): Layout {
  const railW = 44;
  const avail = height - top - bottom;
  // Small phones keep all five bays on screen: tighter gaps, and bays no shorter than a 44 px tap target.
  const gap = avail < 330 ? 5 : 8;
  const h = Math.max(44, (avail - gap * (n - 1)) / n);
  const x = railW + 6;
  const w = width - x - 10;
  const bays: Rect[] = [];
  for (let i = 0; i < n; i++) bays.push({ x, y: top + i * (h + gap), w, h });
  return { bays, railX: railW / 2 + 2 };
}

export function bayAt(l: Layout, x: number, y: number): number | null {
  for (let i = 0; i < l.bays.length; i++) {
    const b = l.bays[i]!;
    // The rail counts as part of the bay row too, so a thumb near the edge still lands.
    if (y >= b.y - 4 && y <= b.y + b.h + 4 && x >= 0) return i;
  }
  return null;
}

export interface Popup {
  bay: number;
  text: string;
  color: string;
  born: number;
}

export interface Fx {
  /** Bay being pressed and how far the hold has filled, 0..1. */
  hold: { bay: number; p: number } | null;
  /** Wall time each bay was last shocked or broken, for a brief jolt. */
  jolt: number[];
  popups: Popup[];
  reducedMotion: boolean;
  /** Bay to point at in the tutorial. */
  point: number | null;
  /** Bays that ignore input right now (tutorial). */
  locked: boolean[];
  banner: { text: string; born: number } | null;
}

const TAU = Math.PI * 2;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  width = 0;
  height = 0;
  /** Smooth animation phase per bay, so motion stops when a machine stops. */
  private spin: number[] = [];
  private lastNow = 0;
  /** Last drawn state per bay and when it changed, for transitions. */
  private shown: (Visible | undefined)[] = [];
  private changedAt: number[] = [];
  private particles: Particle[] = [];
  private nextSmoke: number[] = [];
  private nextSpark = 0;
  private techY: number | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.ctx = ctx;
  }

  resize(width: number, height: number, dpr: number): void {
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
  }

  /** Forget transitions and effects, for a fresh shift. */
  reset(): void {
    this.shown = [];
    this.changedAt = [];
    this.particles = [];
    this.nextSmoke = [];
    this.techY = null;
  }

  draw(game: Game, l: Layout, now: number, fx: Fx): void {
    const c = this.ctx;
    const dt = Math.min(0.1, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = COLORS.bg;
    c.fillRect(0, 0, this.width, this.height);

    // Rail for the technician, with a stop mark at each bay.
    const first = l.bays[0]!;
    const lastBay = l.bays[l.bays.length - 1]!;
    c.strokeStyle = COLORS.bayLine;
    c.lineWidth = 2;
    line(c, l.railX, first.y + 10, l.railX, lastBay.y + lastBay.h - 10);
    for (const b of l.bays) line(c, l.railX - 5, b.y + b.h / 2, l.railX + 5, b.y + b.h / 2);

    for (let i = 0; i < game.bays; i++) {
      const v = game.visible(i);
      const m = game.machines[i]!;
      const before = this.shown[i];
      if (before !== v) {
        if (before !== undefined) {
          this.changedAt[i] = now;
          this.onChange(l.bays[i]!, before, v, now, fx);
        }
        this.shown[i] = v;
      }
      const moving = v !== "broken" && v !== "repair";
      const speed = v === "loud" ? 1.25 : 1;
      this.spin[i] = (this.spin[i] ?? i * 0.7) + (moving ? dt * speed : 0);
      if (v === "broken" && !fx.reducedMotion && now >= (this.nextSmoke[i] ?? 0)) {
        this.nextSmoke[i] = now + 0.22;
        const b = machineBox(l.bays[i]!);
        this.particles.push({ x: b.cx + (Math.random() - 0.5) * b.size * 0.4, y: b.cy - b.size * 0.2, vx: (Math.random() - 0.5) * 8, vy: -22 - Math.random() * 10, born: now, life: 1.4, size: 4, color: "#6b737c", kind: "smoke" });
      }
      this.drawBay(game, l.bays[i]!, i, v, m.d, now, fx);
    }

    this.drawTech(game, l, now, dt, fx);
    this.drawParticles(now, dt);
    this.drawPopups(game, l, now, fx);
    if (fx.banner && now - fx.banner.born < 2.4) this.drawBanner(fx.banner.text, now - fx.banner.born, l);
  }

  /** One-off effects when a bay's state changes. */
  private onChange(r: Rect, from: Visible, to: Visible, now: number, fx: Fx): void {
    if (fx.reducedMotion) return;
    const b = machineBox(r);
    if (to === "broken") {
      for (let k = 0; k < 16; k++) {
        const a = Math.random() * TAU;
        const sp = 60 + Math.random() * 110;
        this.particles.push({ x: b.cx, y: b.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, born: now, life: 0.5 + Math.random() * 0.3, size: 2, color: k % 3 ? COLORS.amber : COLORS.red, kind: "spark" });
      }
    }
    if (from === "repair" && to !== "repair") {
      this.particles.push({ x: b.cx, y: b.cy, vx: 0, vy: 0, born: now, life: 0.6, size: b.size * 0.75, color: COLORS.good, kind: "ring" });
    }
  }

  private drawParticles(now: number, dt: number): void {
    const c = this.ctx;
    this.particles = this.particles.filter((p) => now - p.born < p.life);
    for (const p of this.particles) {
      const a = (now - p.born) / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      c.save();
      if (p.kind === "spark") {
        p.vy += 260 * dt;
        c.globalAlpha = 1 - a;
        c.strokeStyle = p.color;
        c.lineWidth = p.size;
        c.lineCap = "round";
        line(c, p.x, p.y, p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      } else if (p.kind === "smoke") {
        c.globalAlpha = 0.45 * (1 - a);
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, p.size + a * 10, 0, TAU);
        c.fill();
      } else {
        const e = 1 - (1 - a) ** 3;
        c.globalAlpha = 0.9 * (1 - a);
        c.strokeStyle = p.color;
        c.lineWidth = 3 * (1 - a) + 1;
        c.beginPath();
        c.arc(p.x, p.y, p.size * (0.5 + 0.6 * e), 0, TAU);
        c.stroke();
      }
      c.restore();
    }
  }

  private drawBay(game: Game, r: Rect, i: number, v: Visible, d: number, now: number, fx: Fx): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    const kind = m.spec.kind;
    const loud = v === "loud";
    const sign = v === "clear" || loud;
    // Strength of the visible signs: builds with the fault from first warning to breakdown.
    const k = !sign ? 0 : m.defect ? clamp((d - VISIBLE_P) / (1 - VISIBLE_P), 0, 1) * 0.85 + 0.15 : 0.3;
    const age = now - (this.changedAt[i] ?? -9);
    const jolt = Math.max(0, 1 - (now - (fx.jolt[i] ?? -9)) / 0.5);
    let ox = 0;
    let oy = 0;
    const rattle = m.defect && sign ? clamp((d - 0.65) / 0.35, 0, 1) * 2 : 0;
    if (!fx.reducedMotion && (rattle > 0 || jolt > 0)) {
      const amp = rattle + jolt * 4;
      ox = Math.sin(now * 61 + i) * amp;
      oy = Math.cos(now * 47 + i * 3) * amp * 0.5;
    }
    c.save();
    c.translate(ox, oy);

    // Panel, warming towards amber as a fault grows and pulsing red when down.
    c.fillStyle = COLORS.bay;
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.fill();
    if (sign && m.defect) {
      const warm = clamp((d - 0.5) / 0.4, 0, 1);
      c.fillStyle = `rgba(185, 119, 58, ${warm * (0.1 + 0.05 * Math.sin(now * (4 + 8 * k)))})`;
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.fill();
    }
    if (v === "broken") {
      c.fillStyle = `rgba(239, 83, 80, ${0.11 + 0.06 * Math.sin(now * 6)})`;
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.fill();
    }
    // Outline: red for a breakdown, amber for the technician's bay or the queued one.
    const target = game.target === i;
    const queued = game.queue?.bay === i;
    let outline = COLORS.bayLine;
    let lw = 1.5;
    if (v === "broken") {
      outline = COLORS.red;
      lw = 2.5;
    } else if (target || v === "repair") {
      outline = COLORS.amber;
      lw = 2.5;
    } else if (loud && fx.reducedMotion) {
      outline = Math.sin(now * 12) > 0 ? COLORS.amber : COLORS.warm;
      lw = 2.5;
    }
    c.strokeStyle = outline;
    c.lineWidth = lw;
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.stroke();
    if (queued && !target) {
      c.strokeStyle = COLORS.amber;
      c.lineWidth = 2;
      c.setLineDash([6, 5]);
      c.lineDashOffset = fx.reducedMotion ? 0 : -now * 18;
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.stroke();
      c.setLineDash([]);
    }
    // A glow that fades out when the state changes, so a new warning catches the eye.
    if (age < 0.7 && (sign || v === "broken" || v === "healthy")) {
      const glow = v === "broken" ? COLORS.red : v === "healthy" ? COLORS.good : COLORS.amber;
      const e = age / 0.7;
      c.save();
      c.globalAlpha = (1 - e) * 0.8;
      c.strokeStyle = glow;
      c.lineWidth = 2 + 5 * (1 - e);
      roundRect(c, r.x - 2 - 3 * e, r.y - 2 - 3 * e, r.w + 4 + 6 * e, r.h + 4 + 6 * e, 14);
      c.stroke();
      c.restore();
    }

    // Machine drawing on the left half.
    const box = machineBox(r);
    const ink = v === "broken" ? COLORS.inkDim : sign ? "#b3bac2" : COLORS.ink;
    c.save();
    c.strokeStyle = ink;
    c.fillStyle = ink;
    c.lineWidth = 2;
    c.lineCap = "round";
    c.lineJoin = "round";
    this.drawMachine(kind, box.cx, box.cy, box.size, this.spin[i] ?? 0, v, now, i, k);
    c.restore();
    const phys = physicalSign(m);
    if (phys > 0) this.drawPhysical(kind, box.cx, box.cy, box.size, phys, fx.reducedMotion ? 0.35 : now, i);

    // Label row.
    const label = `${i + 1}  ${m.spec.label}`;
    c.font = `700 ${clamp(r.h * 0.13, 12, 15)}px "Sofia Sans", system-ui, sans-serif`;
    c.textBaseline = "top";
    c.textAlign = "left";
    c.fillStyle = COLORS.muted;
    c.fillText(label, r.x + 12, r.y + 8);

    // Status lamp and word on the right. The lamp blinks faster as the fault grows.
    const { word, color } = statusOf(game, i, v);
    const lampX = r.x + r.w - 18;
    const lampY = r.y + 16;
    let lampA = 1;
    if (sign) lampA = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * (3 + 11 * k)));
    else if (v === "broken") lampA = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * 7));
    c.save();
    c.globalAlpha = lampA;
    c.beginPath();
    c.arc(lampX, lampY, 5.5, 0, TAU);
    c.fillStyle = color;
    c.fill();
    c.restore();
    c.save();
    c.globalAlpha = clamp(age / 0.25, 0, 1);
    c.font = `700 ${clamp(r.h * 0.11, 11, 14)}px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    c.textAlign = "right";
    c.fillStyle = color === COLORS.inkDim ? COLORS.muted : color;
    c.fillText(word, lampX - 12, r.y + 9 - 4 * (1 - clamp(age / 0.25, 0, 1)));
    c.restore();

    // Condition-monitoring trend on the right half, with a scan or repair shown over it.
    const T = trendRect(r);
    this.drawTrend(game, T, i, v, now);
    if (game.revealed(i) && v !== "repair") this.drawScan(game, T, i, now);
    else if (target && game.job?.type === "inspect") this.drawScanning(T, now, game.job.stage === "work");
    if (v === "repair" || (target && game.job?.type === "fix")) this.drawRepair(game, T, i, v);

    // Press-and-hold ring.
    if (fx.hold && fx.hold.bay === i) {
      const rr = Math.min(24, T.h * 0.32);
      const hx = T.x + T.w / 2;
      const hy = T.y + T.h / 2;
      c.fillStyle = "rgba(20, 23, 27, 0.75)";
      c.beginPath();
      c.arc(hx, hy, rr + 6, 0, TAU);
      c.fill();
      c.strokeStyle = COLORS.bayLine;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(hx, hy, rr, 0, TAU);
      c.stroke();
      c.strokeStyle = COLORS.scan;
      c.lineCap = "round";
      c.beginPath();
      c.arc(hx, hy, rr, -Math.PI / 2, -Math.PI / 2 + TAU * fx.hold.p);
      c.stroke();
      c.font = `700 10px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
      c.fillStyle = COLORS.scan;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("SCAN", hx, hy);
    }

    // Tutorial pointer and locked bays.
    if (fx.locked[i]) {
      c.fillStyle = "rgba(20, 23, 27, 0.55)";
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.fill();
    }
    if (fx.point === i) {
      const a = 0.5 + 0.5 * Math.sin(now * 5);
      c.strokeStyle = `rgba(242, 163, 58, ${0.45 + 0.5 * a})`;
      c.lineWidth = 3;
      roundRect(c, r.x - 4 - a * 2, r.y - 4 - a * 2, r.w + 8 + a * 4, r.h + 8 + a * 4, 15);
      c.stroke();
    }
    c.restore();
  }

  /** The live reading of one machine: a scrolling line against its warning and alarm limits. */
  private drawTrend(game: Game, T: Rect, i: number, v: Visible, now: number): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    c.save();
    c.fillStyle = "#171a1e";
    roundRect(c, T.x, T.y, T.w, T.h, 7);
    c.fill();
    c.strokeStyle = COLORS.bayLine;
    c.lineWidth = 1;
    roundRect(c, T.x, T.y, T.w, T.h, 7);
    c.stroke();
    roundRect(c, T.x, T.y, T.w, T.h, 7);
    c.clip();

    const x0 = T.x + 6;
    const x1 = T.x + T.w - 8;
    // A short panel gives the plot its full height; the reading's name sits over the empty top.
    const short = T.h < 40;
    const y0 = short ? T.y + 4 : T.y + 18;
    const y1 = short ? T.y + T.h - 4 : T.y + T.h - 6;
    const yOf = (val: number) => y1 - (Math.min(val, 0.95) / 0.95) * (y1 - y0);
    const warnY = yOf(trendLevel(VISIBLE_P));
    const alarmY = yOf(trendLevel(LOUD_P));
    c.lineWidth = 1;
    c.setLineDash([3, 4]);
    // In a short panel the limit lines start after the reading's name so they don't strike it out.
    c.font = `400 10px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    // On the smallest phones the panel is too short for the name; the line and lamp still carry it.
    const tiny = T.h < 24;
    const lx0 = short && !tiny ? T.x + 12 + c.measureText(m.spec.reads.toUpperCase()).width : x0;
    c.strokeStyle = "rgba(242, 163, 58, 0.4)";
    line(c, lx0, warnY, x1, warnY);
    c.strokeStyle = "rgba(239, 83, 80, 0.45)";
    line(c, lx0, alarmY, x1, alarmY);
    c.setLineDash([]);

    const t = m.trend;
    const n = t.length;
    const latest = (t[n - 1]! + t[n - 2]! + t[n - 3]!) / 3;
    const stopped = v === "broken" || v === "repair";
    // A real fault colours the line with its alarm level; a false alarm leaves it plain.
    const level = m.defect ? Math.max(m.d, latest >= trendLevel(LOUD_P) ? LOUD_P : latest >= trendLevel(VISIBLE_P) ? VISIBLE_P : 0) : 0;
    const color = stopped ? COLORS.inkDim : level >= LOUD_P ? COLORS.red : level >= VISIBLE_P ? COLORS.amber : "#c3c9cf";
    // Scroll smoothly between samples.
    const frac = (game.t * 10) % 1;
    const dx = (x1 - x0) / (n - 2);
    c.beginPath();
    for (let k = 0; k < n; k++) {
      const x = x0 + (k - frac) * dx;
      // Light smoothing: the reading is a trend, not raw sensor noise.
      const y = yOf((t[Math.max(0, k - 1)]! + 2 * t[k]! + t[Math.min(n - 1, k + 1)]!) / 4);
      if (k === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    const lastX = x0 + (n - 1 - frac) * dx;
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.lineJoin = "round";
    c.stroke();
    c.lineTo(lastX, y1);
    c.lineTo(x0 - dx, y1);
    c.closePath();
    c.globalAlpha = 0.12;
    c.fillStyle = color;
    c.fill();
    c.globalAlpha = 1;
    c.beginPath();
    c.arc(lastX, yOf((t[n - 2]! + 3 * t[n - 1]!) / 4), 2.6, 0, TAU);
    c.fill();

    c.font = `400 10px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    c.fillStyle = COLORS.inkDim;
    c.textAlign = "left";
    c.textBaseline = "top";
    if (!tiny) c.fillText(m.spec.reads.toUpperCase(), T.x + 6, T.y + 5);
    void now;
    c.restore();
  }

  /** A sweep across the trend while the technician is scanning. */
  private drawScanning(T: Rect, now: number, working: boolean): void {
    const c = this.ctx;
    c.save();
    roundRect(c, T.x, T.y, T.w, T.h, 7);
    c.clip();
    c.strokeStyle = COLORS.scan;
    c.lineWidth = 1.5;
    roundRect(c, T.x + 0.5, T.y + 0.5, T.w - 1, T.h - 1, 7);
    c.stroke();
    if (working) {
      const x = T.x + ((now * 1.8) % 1) * T.w;
      const g = c.createLinearGradient(x - 30, 0, x, 0);
      g.addColorStop(0, "rgba(108, 182, 255, 0)");
      g.addColorStop(1, "rgba(108, 182, 255, 0.35)");
      c.fillStyle = g;
      c.fillRect(x - 30, T.y, 30, T.h);
    }
    c.restore();
  }

  private drawMachine(kind: Kind, cx: number, cy: number, s: number, spin: number, v: Visible, now: number, i: number, k: number): void {
    const c = this.ctx;
    const sign = v === "clear" || v === "loud";
    /** Sign strength grows with the fault, so warnings build up instead of switching on. */
    const fade = 0.35 + 0.65 * k;
    const loud = v === "loud";
    const broken = v === "broken";
    switch (kind) {
      case "pump": {
        // Motor on the left, shaft, volute on the right.
        const r = s * 0.3;
        const px = cx + s * 0.18;
        c.strokeRect(cx - s * 0.62, cy - s * 0.17, s * 0.42, s * 0.34);
        for (let k = 1; k < 4; k++) line(c, cx - s * 0.62 + k * s * 0.105, cy - s * 0.17, cx - s * 0.62 + k * s * 0.105, cy + s * 0.17);
        line(c, cx - s * 0.2, cy, px - r, cy);
        c.beginPath();
        c.arc(px, cy, r, 0, TAU);
        c.stroke();
        line(c, px, cy - r, px + r * 1.25, cy - r);
        for (let k = 0; k < 4; k++) {
          const a = spin * 6 + (k * TAU) / 4;
          line(c, px, cy, px + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75);
        }
        if (sign) {
          // Shimmer ring around the shaft.
          for (let k = 0; k < (loud ? 3 : 2); k++) {
            const ph = (now * (loud ? 1.6 : 1.1) + k / 3) % 1;
            c.save();
            c.strokeStyle = loud ? COLORS.amber : "#c7ccd2";
            c.globalAlpha = (1 - ph) * 0.8 * fade;
            c.beginPath();
            c.arc(cx - s * 0.2 + (px - r - (cx - s * 0.2)) / 2, cy, 4 + ph * s * 0.22, 0, TAU);
            c.stroke();
            c.restore();
          }
        }
        break;
      }
      case "fan": {
        const r = s * 0.42;
        c.beginPath();
        c.arc(cx, cy, r, 0, TAU);
        c.stroke();
        const wob = sign ? (0.04 + 0.14 * k) * r : 0;
        const hx = cx + Math.cos(now * 9) * wob;
        const hy = cy + Math.sin(now * 9) * wob;
        c.beginPath();
        c.arc(hx, hy, r * 0.12, 0, TAU);
        c.fill();
        for (let k = 0; k < 3; k++) {
          const a = spin * 5 + (k * TAU) / 3;
          c.beginPath();
          c.moveTo(hx, hy);
          c.quadraticCurveTo(hx + Math.cos(a + 0.5) * r * 0.6, hy + Math.sin(a + 0.5) * r * 0.6, hx + Math.cos(a) * r * 0.85, hy + Math.sin(a) * r * 0.85);
          c.stroke();
        }
        break;
      }
      case "gearbox": {
        const w = s * 1.1;
        const h = s * 0.62;
        c.strokeRect(cx - w / 2, cy - h / 2, w, h);
        gear(c, cx - w * 0.2, cy, h * 0.3, 10, spin * 3);
        gear(c, cx + w * 0.2, cy, h * 0.3, 10, -spin * 3 + 0.3);
        line(c, cx - w / 2 - s * 0.12, cy, cx - w / 2, cy);
        line(c, cx + w / 2, cy, cx + w / 2 + s * 0.12, cy);
        if (sign) {
          // Heat haze rising off the case.
          c.save();
          c.strokeStyle = loud ? COLORS.amber : "#c7ccd2";
          for (let k = 0; k < (loud ? 4 : 3); k++) {
            const x0 = cx - w * 0.3 + k * w * 0.2;
            const ph = (now * 0.9 + k * 0.27) % 1;
            c.globalAlpha = (1 - ph) * 0.85 * fade;
            c.beginPath();
            for (let t = 0; t <= 1; t += 0.1) {
              const y = cy - h / 2 - 4 - t * s * 0.32 - ph * 6;
              const x = x0 + Math.sin(t * 9 + now * 6 + k) * 3;
              if (t === 0) c.moveTo(x, y);
              else c.lineTo(x, y);
            }
            c.stroke();
          }
          c.restore();
        }
        break;
      }
      case "transformer": {
        const w = s * 0.9;
        const h = s * 0.58;
        const top = cy - h / 2 + s * 0.08;
        c.strokeRect(cx - w / 2, top, w, h);
        for (let k = 1; k < 6; k++) line(c, cx - w / 2 + (k * w) / 6, top + h * 0.2, cx - w / 2 + (k * w) / 6, top + h * 0.85);
        const bx = [cx - w * 0.3, cx, cx + w * 0.3];
        for (const x of bx) {
          c.strokeRect(x - 3, top - s * 0.18, 6, s * 0.18);
          line(c, x - 6, top - s * 0.18, x + 6, top - s * 0.18);
        }
        // Healthy hum: a faint field line breathing.
        if (!broken) {
          c.save();
          c.globalAlpha = 0.35 + 0.15 * Math.sin(spin * 4);
          line(c, cx - w * 0.38, top + h + 5, cx + w * 0.38, top + h + 5);
          c.restore();
        }
        if (sign) {
          // Arc flicker at one bushing.
          const flick = Math.sin(now * 37 + i) > 0.7 - 0.9 * k;
          if (flick) {
            const x = bx[2]!;
            c.save();
            c.strokeStyle = loud ? COLORS.amber : "#dfe3e7";
            c.beginPath();
            c.moveTo(x, top - s * 0.18);
            for (let k = 1; k <= 4; k++) c.lineTo(x + (k % 2 ? 6 : -4) + Math.sin(now * 80 + k) * 2, top - s * 0.18 - k * 5);
            c.stroke();
            c.restore();
          }
          if (loud) {
            // Smoke wisps.
            c.save();
            for (let k = 0; k < 3; k++) {
              const ph = (now * 0.7 + k / 3) % 1;
              c.globalAlpha = (1 - ph) * 0.5;
              c.fillStyle = "#8b949e";
              c.beginPath();
              c.arc(bx[2]! + Math.sin(ph * 5 + k) * 6, top - s * 0.2 - ph * s * 0.35, 3 + ph * 6, 0, TAU);
              c.fill();
            }
            c.restore();
          }
        }
        break;
      }
      case "inverter": {
        const w = s * 0.72;
        const h = s * 0.86;
        c.strokeRect(cx - w / 2, cy - h / 2, w, h);
        // Output meter: steady when healthy, dips and twitches with a fault.
        const mw = w * 0.7;
        const mx = cx - mw / 2;
        const my = cy - h * 0.25;
        c.strokeRect(mx, my, mw, h * 0.14);
        let level = broken ? 0 : 0.8 + 0.03 * Math.sin(spin * 3);
        if (sign) level = 0.8 - 0.25 * k + 0.08 * (1 + 2 * k) * Math.sin(now * (5 + 8 * k)) + (Math.sin(now * 31) > 0.95 - 0.3 * k ? -0.25 * k : 0);
        c.fillRect(mx + 2, my + 2, Math.max(0, (mw - 4) * level), h * 0.14 - 4);
        for (let k = 0; k < 3; k++) line(c, cx - w * 0.3, cy + h * (0.05 + k * 0.1), cx + w * 0.3, cy + h * (0.05 + k * 0.1));
        // Front lamp.
        const lampOn = loud ? Math.sin(now * 16) > 0 : true;
        c.beginPath();
        c.arc(cx, cy + h * 0.36, 4, 0, TAU);
        if (lampOn) {
          c.save();
          c.fillStyle = loud ? COLORS.amber : broken ? COLORS.inkDim : COLORS.ink;
          c.fill();
          c.restore();
        } else c.stroke();
        break;
      }
    }
    if (broken) {
      // A stopped machine gets a cross-hatch, so it reads without colour.
      c.save();
      c.strokeStyle = COLORS.red;
      c.globalAlpha = 0.8;
      c.lineWidth = 3;
      line(c, cx - s * 0.25, cy - s * 0.25, cx + s * 0.25, cy + s * 0.25);
      line(c, cx + s * 0.25, cy - s * 0.25, cx - s * 0.25, cy + s * 0.25);
      c.restore();
    }
  }

  /**
   * Signs a walkdown would catch but the sensors miss: a seal leak, a rattling guard, a hot spot on
   * the tank, smoke from a vent. They start faint and grow with the fault.
   */
  private drawPhysical(kind: Kind, cx: number, cy: number, s: number, p: number, now: number, i: number): void {
    const c = this.ctx;
    c.save();
    const drips = (x: number, y0: number, color: string) => {
      const floor = cy + s * 0.46;
      const n = 1 + Math.floor(p * 3);
      c.fillStyle = color;
      for (let k = 0; k < n; k++) {
        const ph = (now * (0.7 + 1.3 * p) + k / n + i * 0.37) % 1;
        const y = y0 + (floor - y0) * ph * ph;
        c.globalAlpha = 0.9;
        c.beginPath();
        c.ellipse(x, y, 2.2, 3.2, 0, 0, TAU);
        c.fill();
      }
      c.globalAlpha = 0.35 + 0.35 * p;
      c.beginPath();
      c.ellipse(x, floor + 2, s * (0.09 + 0.28 * p), 2.5 + 2.5 * p, 0, 0, TAU);
      c.fill();
    };
    switch (kind) {
      case "pump": {
        // Seal leak under the volute.
        drips(cx + s * 0.18, cy + s * 0.3, "#7fb0d0");
        break;
      }
      case "gearbox": {
        // Oil weeping from the bottom seam.
        c.strokeStyle = "#b8873a";
        c.globalAlpha = 0.5 + 0.4 * p;
        c.lineWidth = 2;
        line(c, cx + s * 0.05, cy + s * 0.31, cx + s * (0.05 + 0.25 * p), cy + s * 0.31);
        c.globalAlpha = 1;
        drips(cx + s * 0.12, cy + s * 0.31, "#b8873a");
        break;
      }
      case "fan": {
        // Loose guard: the ring rattles and clicks.
        const r = s * 0.42;
        const j = (1 + 3 * p) * Math.sin(now * 47 + i);
        c.strokeStyle = "#c7ccd2";
        c.lineWidth = 1.5;
        c.globalAlpha = 0.45 + 0.4 * p;
        c.beginPath();
        c.arc(cx + j, cy - j * 0.4, r + 4, 0, TAU);
        c.stroke();
        if (Math.sin(now * 9 + i) > 0.3 - 0.6 * p) {
          c.globalAlpha = 0.6 + 0.4 * p;
          for (const side of [-1, 1]) {
            for (let k = 0; k < 2; k++) {
              c.beginPath();
              c.arc(cx + side * (r + 6), cy - r * 0.6, 4 + k * 4, side < 0 ? Math.PI * 0.75 : -Math.PI * 0.25, side < 0 ? Math.PI * 1.25 : Math.PI * 0.25);
              c.stroke();
            }
          }
        }
        break;
      }
      case "transformer": {
        // Hot spot on the tank wall: paint darkening and a slow glow.
        const w = s * 0.9;
        const h = s * 0.58;
        const top = cy - h / 2 + s * 0.08;
        const gx = cx - w * 0.22;
        const gy = top + h * 0.6;
        const g = c.createRadialGradient(gx, gy, 1, gx, gy, s * (0.12 + 0.18 * p));
        g.addColorStop(0, `rgba(242, 140, 58, ${0.25 + 0.45 * p * (0.75 + 0.25 * Math.sin(now * 3 + i))})`);
        g.addColorStop(1, "rgba(242, 140, 58, 0)");
        c.fillStyle = g;
        c.fillRect(cx - w / 2, top, w, h);
        break;
      }
      case "inverter": {
        // Smoke curling from the top vent and a scorch mark beside it.
        const w = s * 0.72;
        const h = s * 0.86;
        const vx = cx + w * 0.22;
        const vy = cy - h / 2;
        c.fillStyle = "#5a4636";
        c.globalAlpha = 0.4 + 0.5 * p;
        c.beginPath();
        c.ellipse(vx, vy + 6, 5 + 5 * p, 3 + 2 * p, 0, 0, TAU);
        c.fill();
        c.fillStyle = "#9aa3ad";
        const n = 2 + Math.floor(p * 2);
        for (let k = 0; k < n; k++) {
          const ph = (now * 0.6 + k / n + i * 0.21) % 1;
          c.globalAlpha = (1 - ph) * (0.25 + 0.4 * p);
          c.beginPath();
          c.arc(vx + Math.sin(ph * 6 + k) * 4, vy - ph * s * 0.26, 2.5 + ph * 5, 0, TAU);
          c.fill();
        }
        break;
      }
    }
    c.restore();
  }

  /** Scan result over the trend: the sensor picture, then a plain verdict. */
  private drawScan(game: Game, T: Rect, i: number, now: number): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    const left = m.revealUntil - game.t;
    const shownFor = REVEAL - left;
    const alpha = clamp(Math.min(left / 0.4, shownFor / 0.2), 0, 1);
    const { x: x0, y: y0, w, h } = T;
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = "rgba(14, 22, 32, 0.94)";
    roundRect(c, x0, y0, w, h, 7);
    c.fill();
    c.strokeStyle = COLORS.scan;
    c.lineWidth = 1.5;
    roundRect(c, x0, y0, w, h, 7);
    c.stroke();
    roundRect(c, x0, y0, w, h, 7);
    c.clip();
    const fault = m.finding === "fault";
    const severity = fault ? (m.broken ? 1 : 0.3 + m.d * 0.7) : 0;
    const thermal = m.spec.kind === "transformer" || m.spec.kind === "inverter";
    // A short panel puts the title and verdict on one line and keeps the plot below it.
    const compact = h < 40;
    const py0 = compact ? y0 + 15 : y0 + 18;
    const ph = compact ? h - 18 : h - 36;
    if (thermal) {
      const g = c.createRadialGradient(x0 + w * 0.7, py0 + ph / 2, 1, x0 + w * 0.7, py0 + ph / 2, ph * (0.4 + severity * 0.7));
      g.addColorStop(0, fault ? `rgba(242, 163, 58, ${0.4 + severity * 0.5})` : "rgba(108, 182, 255, 0.18)");
      g.addColorStop(1, "rgba(108, 182, 255, 0)");
      c.fillStyle = g;
      c.fillRect(x0, py0, w, ph);
    } else {
      c.strokeStyle = fault ? COLORS.amber : COLORS.scan;
      c.lineWidth = 1.4;
      const mid = py0 + ph / 2;
      c.beginPath();
      for (let k = 0; k <= 70; k++) {
        const t = k / 70;
        const base = Math.sin(t * 34 + now * 10) * ph * 0.1;
        const spike = fault && (k + Math.floor(now * 18)) % 9 === 0 ? ph * 0.4 * severity * (k % 2 ? 1 : -1) : 0;
        const x = x0 + 4 + t * (w - 8);
        if (k === 0) c.moveTo(x, mid + base + spike);
        else c.lineTo(x, mid + base + spike);
      }
      c.stroke();
    }
    c.font = `400 10px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    c.fillStyle = COLORS.scan;
    c.textAlign = "left";
    c.textBaseline = "top";
    if (h >= 24) c.fillText(compact ? (thermal ? "HEAT SCAN" : "SCAN") : thermal ? "THERMAL SCAN" : "VIBRATION SCAN", x0 + 6, compact ? y0 + 3 : y0 + 5);
    const verdict = fault ? "FAULT FOUND" : m.finding === "glitch" ? "SENSOR GLITCH" : "NO FAULT";
    c.font = `700 12px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    c.fillStyle = fault ? COLORS.amber : COLORS.scan;
    if (compact) {
      c.textAlign = "right";
      c.fillText(verdict, x0 + w - 6, y0 + 2);
    } else {
      c.textBaseline = "bottom";
      c.fillText(verdict, x0 + 6, y0 + h - 4);
    }
    // Time left on the result.
    c.fillStyle = "rgba(108, 182, 255, 0.5)";
    c.fillRect(x0, y0 + h - 2, w * clamp(left / REVEAL, 0, 1), 2);
    c.restore();
  }

  /** Repair progress over the trend, or a note that the technician is on the way. */
  private drawRepair(game: Game, T: Rect, i: number, v: Visible): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    c.save();
    c.fillStyle = "rgba(23, 26, 30, 0.97)";
    roundRect(c, T.x, T.y, T.w, T.h, 7);
    c.fill();
    c.textAlign = "left";
    c.textBaseline = "top";
    c.font = `400 10px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    if (v !== "repair") {
      c.fillStyle = COLORS.amber;
      c.fillText(v === "broken" ? "TECHNICIAN ON THE WAY" : "ON THE WAY TO FIX", T.x + 6, T.y + 5);
      c.restore();
      return;
    }
    const total = m.repairTotal;
    const p = clamp(1 - m.repairLeft / Math.max(0.001, total), 0, 1);
    if (T.h < 24) {
      // Smallest phones: one line, the bar and the time left.
      const back = `${Math.max(0, m.repairLeft).toFixed(1)} s`;
      c.font = `700 12px "Sofia Sans", system-ui, sans-serif`;
      const tw = c.measureText(back).width;
      const bw = T.w - tw - 22;
      const by = T.y + T.h / 2 - 4;
      c.fillStyle = COLORS.bayLine;
      roundRect(c, T.x + 8, by, bw, 8, 4);
      c.fill();
      c.fillStyle = COLORS.amber;
      roundRect(c, T.x + 8, by, Math.max(8, bw * p), 8, 4);
      c.fill();
      c.fillStyle = COLORS.text;
      c.textAlign = "right";
      c.textBaseline = "middle";
      c.fillText(back, T.x + T.w - 6, T.y + T.h / 2);
      c.restore();
      return;
    }
    c.fillStyle = COLORS.amber;
    c.fillText(total >= 4.9 ? "REBUILD AFTER BREAKDOWN" : "REPAIRING", T.x + 6, T.y + 5);
    const compact = T.h < 40;
    const bx = T.x + 8;
    const bw = T.w - 16;
    const by = compact ? T.y + T.h - 13 : T.y + T.h / 2 - 4;
    c.fillStyle = COLORS.bayLine;
    roundRect(c, bx, by, bw, 9, 4.5);
    c.fill();
    c.fillStyle = COLORS.amber;
    roundRect(c, bx, by, Math.max(9, bw * p), 9, 4.5);
    c.fill();
    c.font = `700 12px "Sofia Sans", system-ui, sans-serif`;
    c.fillStyle = COLORS.text;
    const back = `Back in ${Math.max(0, m.repairLeft).toFixed(1)} s`;
    if (compact) {
      c.textAlign = "right";
      c.fillText(back, T.x + T.w - 6, T.y + 3);
    } else {
      c.textBaseline = "bottom";
      c.fillText(back, T.x + 6, T.y + T.h - 4);
    }
    c.restore();
  }

  private drawTech(game: Game, l: Layout, now: number, dt: number, fx: Fx): void {
    const c = this.ctx;
    const pos = game.techPos;
    const lo = Math.floor(pos);
    const hi = Math.min(l.bays.length - 1, lo + 1);
    const f = pos - lo;
    const yc = (b: Rect) => b.y + b.h / 2;
    const target = yc(l.bays[lo]!) * (1 - f) + yc(l.bays[hi]!) * f;
    // Ease towards the sim position so a 60 Hz step never shows as a jump.
    const prev = this.techY ?? target;
    const y = fx.reducedMotion ? target : prev + (target - prev) * Math.min(1, dt * 18);
    this.techY = y;
    const x = l.railX;
    const walking = game.job?.stage === "walk";
    const working = game.job?.stage === "work";
    const inspecting = game.job?.type === "inspect";
    const bob = walking && !fx.reducedMotion ? Math.abs(Math.sin(now * 14)) * 1.6 : 0;
    c.save();
    // Shadow.
    c.fillStyle = "rgba(0, 0, 0, 0.35)";
    c.beginPath();
    c.ellipse(x, y + 17, 9, 2.5, 0, 0, TAU);
    c.fill();
    c.translate(0, -bob);
    c.fillStyle = COLORS.amber;
    c.strokeStyle = COLORS.amber;
    c.lineWidth = 3;
    c.lineCap = "round";
    const step = walking && !fx.reducedMotion ? Math.sin(now * 14) * 4 : 0;
    line(c, x, y + 6, x - 3 + step, y + 16);
    line(c, x, y + 6, x + 3 - step, y + 16);
    // Arms swing while walking.
    c.lineWidth = 2.5;
    line(c, x - 5, y - 4, x - 7 - step * 0.6, y + 4);
    if (!working) line(c, x + 5, y - 4, x + 7 + step * 0.6, y + 4);
    roundRect(c, x - 6, y - 8, 12, 15, 4);
    c.fill();
    // Reflective stripe.
    c.fillStyle = "#e8e2c8";
    c.fillRect(x - 6, y - 2, 12, 2);
    c.fillStyle = "#d9b48a";
    c.beginPath();
    c.arc(x, y - 13, 4.5, 0, TAU);
    c.fill();
    c.fillStyle = COLORS.amber;
    c.beginPath();
    c.arc(x, y - 15, 6.5, Math.PI, 0);
    c.fill();
    c.fillRect(x - 8.5, y - 15.5, 17, 2.5);
    if (working && !inspecting) {
      // Wrench swing, with a spark now and then.
      const a = fx.reducedMotion ? 0.3 : Math.sin(now * 14) * 0.6;
      c.save();
      c.translate(x + 6, y - 3);
      c.rotate(a);
      c.strokeStyle = "#c9d1d9";
      c.lineWidth = 2.5;
      line(c, 0, 0, 11, 0);
      c.beginPath();
      c.arc(12, 0, 3, 0, TAU);
      c.stroke();
      c.restore();
      if (!fx.reducedMotion && now > this.nextSpark) {
        this.nextSpark = now + 0.18;
        const b = l.bays[game.job!.bay]!;
        const bx = b.x + 8;
        this.particles.push({ x: bx, y: y - 2, vx: 40 + Math.random() * 60, vy: -40 - Math.random() * 60, born: now, life: 0.35, size: 1.5, color: COLORS.close, kind: "spark" });
      }
    }
    if (working && inspecting) {
      // Scanner waves towards the bay.
      c.strokeStyle = COLORS.scan;
      c.lineWidth = 1.5;
      c.fillStyle = COLORS.scan;
      c.fillRect(x + 6, y - 4, 4, 6);
      for (let k = 0; k < 3; k++) {
        const ph = fx.reducedMotion ? k / 3 : (now * 2 + k / 3) % 1;
        c.globalAlpha = 1 - ph;
        c.beginPath();
        c.arc(x + 9, y - 1, 4 + ph * 12, -0.6, 0.6);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    c.restore();
  }

  private drawPopups(game: Game, l: Layout, now: number, fx: Fx): void {
    const c = this.ctx;
    fx.popups = fx.popups.filter((p) => now - p.born < 1.4);
    for (const p of fx.popups) {
      const r = l.bays[p.bay];
      if (!r) continue;
      const age = now - p.born;
      const rise = 1 - (1 - clamp(age / 1.4, 0, 1)) ** 3;
      const pop = fx.reducedMotion ? 1 : age < 0.15 ? 0.6 + (age / 0.15) * 0.55 : age < 0.3 ? 1.15 - ((age - 0.15) / 0.15) * 0.15 : 1;
      const box = machineBox(r);
      c.save();
      c.globalAlpha = clamp((1.4 - age) / 0.4, 0, 1);
      c.translate(box.cx, box.cy - (fx.reducedMotion ? 0 : rise * 18));
      c.scale(pop, pop);
      const size = clamp(r.h * 0.13, 14, 17);
      c.font = `700 ${size}px "Sofia Sans", system-ui, sans-serif`;
      const tw = c.measureText(p.text).width;
      // A solid pill, so the label reads over the drawing.
      c.fillStyle = "rgba(20, 23, 27, 0.92)";
      roundRect(c, -tw / 2 - 10, -size / 2 - 7, tw + 20, size + 14, (size + 14) / 2);
      c.fill();
      c.strokeStyle = p.color;
      c.lineWidth = 1.5;
      roundRect(c, -tw / 2 - 10, -size / 2 - 7, tw + 20, size + 14, (size + 14) / 2);
      c.stroke();
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = p.color;
      c.fillText(p.text, 0, 1);
      c.restore();
    }
    void game;
  }

  private drawBanner(text: string, age: number, l: Layout): void {
    const c = this.ctx;
    const r = l.bays[0]!;
    const w = Math.min(this.width - 40, 340);
    const x = (this.width - w) / 2;
    const inP = clamp(age / 0.3, 0, 1);
    const outP = clamp((2.4 - age) / 0.3, 0, 1);
    const slide = (1 - (1 - inP) ** 3) * outP;
    const y = r.y - 30 + 34 * slide;
    c.save();
    c.globalAlpha = Math.min(inP, outP);
    c.fillStyle = "rgba(20, 23, 27, 0.94)";
    roundRect(c, x, y, w, 40, 10);
    c.fill();
    c.strokeStyle = COLORS.amber;
    c.lineWidth = 1.5;
    roundRect(c, x, y, w, 40, 10);
    c.stroke();
    c.font = `700 15px "Sofia Sans", system-ui, sans-serif`;
    c.fillStyle = COLORS.text;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, this.width / 2, y + 20);
    c.restore();
  }
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  color: string;
  kind: "spark" | "smoke" | "ring";
}

/** Where the machine drawing sits in a bay. */
function machineBox(r: Rect): { cx: number; cy: number; size: number } {
  const size = Math.min(r.h * 0.62, r.w * 0.3);
  return { cx: r.x + 16 + size * 0.62, cy: r.y + r.h / 2 + 8, size };
}

/** The trend panel on the right half of a bay. */
export function trendRect(r: Rect): Rect {
  // Short bays (small phones, where the plant only gets the bottom 60%) tuck the panel closer.
  const top = r.h < 76 ? 24 : 30;
  const bottom = r.h < 76 ? 6 : 10;
  return { x: r.x + r.w * 0.47, y: r.y + top, w: r.w * 0.53 - 12, h: r.h - top - bottom };
}


export function statusOf(game: Game, i: number, v: Visible): { word: string; color: string } {
  const m = game.machines[i]!;
  switch (v) {
    case "repair":
      return { word: "REPAIR", color: COLORS.amber };
    case "broken":
      return { word: "DOWN", color: COLORS.red };
    case "loud":
      return { word: "CRITICAL", color: COLORS.amber };
    case "clear":
      return { word: "WARNING", color: COLORS.amber };
    case "faint":
      return { word: "FAULT FOUND", color: COLORS.scan };
    default:
      if (game.revealed(i)) return { word: "HEALTHY", color: COLORS.scan };
      if (game.target === i && game.job?.type === "inspect") return { word: "SCANNING", color: COLORS.scan };
      void m;
      return { word: "RUNNING", color: COLORS.inkDim };
  }
}

/** Plain-language state for screen readers. */
export function spoken(game: Game, i: number): string {
  const v = game.visible(i);
  const name = game.machines[i]!.spec.label;
  const words: Record<Visible, string> = {
    healthy: "running",
    faint: "early fault found by scan",
    clear: "warning",
    loud: "critical",
    broken: "broken down",
    repair: "under repair",
  };
  return `${name} ${words[v]}`;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
function line(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}
function gear(c: CanvasRenderingContext2D, x: number, y: number, r: number, teeth: number, a: number): void {
  c.beginPath();
  for (let k = 0; k < teeth * 2; k++) {
    const ang = a + (k * Math.PI) / teeth;
    const rr = k % 2 ? r * 0.78 : r;
    const px = x + Math.cos(ang) * rr;
    const py = y + Math.sin(ang) * rr;
    if (k === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
  c.stroke();
  c.beginPath();
  c.arc(x, y, r * 0.25, 0, TAU);
  c.stroke();
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export { LOUD_P, VISIBLE_P };
