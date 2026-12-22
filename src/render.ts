/**
 * The instrument layer: a transparent 2D canvas over the 3D plant (scene.ts) with each machine's
 * name, status and live reading, plus labels and the hold ring. It also owns the floor plan in screen
 * space, so taps, cards and 3D machines always agree. Without WebGL2 it draws a plain stand-in plant.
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

/** A machine's tap area, and how much its card and labels are enlarged: 1 on phones, more on a big window. */
export interface Bay extends Rect {
  k: number;
}

export interface Layout {
  /** Tap area of each machine, in machine order. */
  bays: Bay[];
  /** Screen x of the walkway. */
  cx: number;
  /** Desktop layout: the reading's line gets the full height of its card. */
  wide: boolean;
  /** Whether each machine shows its reading card. The menu's plant goes without. */
  cards: boolean;
}

/** Widest the machine area gets on phones and tablets. */
const MAX_W = 720;
/** On a desktop window the plant may be this many times as wide as it is tall. */
const WIDE_RATIO = 1.35;
/** Bay height that a card at phone size suits; taller desktop bays enlarge it. */
const WIDE_BAY = 200;

/**
 * Machines stand on alternate sides of a walkway: 1, 3 and 5 on the left, 2 and 4 on the right, each half
 * a row further along. The next machine in line is always the one across the aisle.
 * `wide` is the desktop layout: the plant fills the window from `left` across, and cards grow with it.
 */
export function layout(width: number, height: number, n: number, top: number, bottom: number, cards = true, wide?: { left: number }): Layout {
  const avail = height - top - bottom;
  const left = wide?.left ?? 0;
  const w = wide ? Math.min(avail * WIDE_RATIO, (width - left) * 0.86) : Math.min(MAX_W, width - 12);
  const cx = (left + width) / 2;
  const x0 = cx - w / 2;
  const zoom = (h: number) => (wide ? clamp(h / WIDE_BAY, 1, 2) : 1);
  if (n === 1) return { bays: [{ x: x0, y: top, w, h: avail, k: zoom(avail / 2) }], cx, wide: !!wide, cards };
  const gap = 6;
  const rows = Math.ceil(n / 2);
  const pitch = Math.max(44 + gap, (avail + gap) / rows);
  const cw = (w - gap) / 2;
  const bays: Bay[] = [];
  for (let i = 0; i < n; i++) bays.push({ x: x0 + (i % 2) * (cw + gap), y: top + (i * pitch) / 2, w: cw, h: pitch - gap, k: zoom(pitch - gap) });
  return { bays, cx, wide: !!wide, cards };
}

export function bayAt(l: Layout, x: number, y: number): number | null {
  for (let i = 0; i < l.bays.length; i++) {
    const b = l.bays[i]!;
    // Half the gap counts too, so a thumb between two machines still lands.
    if (y >= b.y - 3 && y <= b.y + b.h + 3 && x >= b.x - 6 && x <= b.x + b.w + 3) return i;
  }
  return null;
}

/** Height of the reading card at the foot of a bay. */
export function cardHeight(r: Bay): number {
  return clamp(r.h * 0.4, 36 * r.k, 66 * r.k);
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
  /** Last drawn state per bay and when it changed, for transitions. */
  private shown: (Visible | undefined)[] = [];
  private changedAt: number[] = [];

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
  }

  /** `flat` draws a plain stand-in for the plant, for browsers without WebGL2. */
  draw(game: Game, l: Layout, now: number, fx: Fx, flat: boolean): void {
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.width, this.height);
    if (flat) {
      c.fillStyle = COLORS.bg;
      c.fillRect(0, 0, this.width, this.height);
    }
    for (let i = 0; i < game.bays; i++) {
      const v = game.visible(i);
      if (this.shown[i] !== v) {
        if (this.shown[i] !== undefined) this.changedAt[i] = now;
        this.shown[i] = v;
      }
      if (flat) this.drawFlat(game, l.bays[i]!, i, v);
      if (l.cards) {
        // Drawn at phone size, then enlarged as one piece, so text and lines keep their proportions.
        const { x, y, w, h, k } = l.bays[i]!;
        c.save();
        c.scale(k, k);
        this.drawBay(game, { x: x / k, y: y / k, w: w / k, h: h / k, k: 1 }, i, v, now, fx, l.wide);
        c.restore();
      }
    }
    this.drawPopups(l, now, fx);
    if (fx.banner && now - fx.banner.born < 2.4) this.drawBanner(fx.banner.text, now - fx.banner.born, l);
  }

  private drawFlat(game: Game, r: Bay, i: number, v: Visible): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    const b = machineBox(r);
    c.fillStyle = COLORS.bay;
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.fill();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `700 ${clamp(b.size * 0.3, 15, 26)}px "Sofia Sans", system-ui, sans-serif`;
    c.fillStyle = v === "broken" ? COLORS.red : COLORS.ink;
    c.fillText(m.spec.label, b.cx, b.cy - 8);
    const here = game.job?.bay === i ? "Technician here" : "";
    const sign = physicalSign(m) > 0 ? SIGN_WORD[m.spec.kind] : here;
    c.font = `400 13px "Sofia Sans", system-ui, sans-serif`;
    c.fillStyle = COLORS.muted;
    c.fillText(sign, b.cx, b.cy + 14);
  }

  private drawBay(game: Game, r: Bay, i: number, v: Visible, now: number, fx: Fx, wide: boolean): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    const loud = v === "loud";
    const sign = v === "clear" || loud;
    // Strength of the visible signs: builds with the fault from first warning to breakdown.
    const k = !sign ? 0 : m.defect ? clamp((m.d - VISIBLE_P) / (1 - VISIBLE_P), 0, 1) * 0.85 + 0.15 : 0.3;
    const age = now - (this.changedAt[i] ?? -9);
    const target = game.target === i;
    const queued = game.queue?.bay === i;
    const card = cardRect(r);

    c.fillStyle = "rgba(20, 23, 27, 0.86)";
    roundRect(c, card.x, card.y, card.w, card.h, 9);
    c.fill();
    if (v === "broken") {
      c.fillStyle = `rgba(239, 83, 80, ${0.14 + 0.07 * Math.sin(now * 6)})`;
      roundRect(c, card.x, card.y, card.w, card.h, 9);
      c.fill();
    }
    // Outline: red for a breakdown, amber for a warning or the technician's machine, dashed when next.
    c.strokeStyle = v === "broken" ? COLORS.red : target || v === "repair" || sign ? COLORS.amber : "rgba(154, 163, 173, 0.35)";
    c.lineWidth = v === "broken" || target || v === "repair" || loud ? 2 : 1;
    if (queued && !target) {
      c.strokeStyle = COLORS.amber;
      c.lineWidth = 2;
      c.setLineDash([6, 5]);
      c.lineDashOffset = fx.reducedMotion ? 0 : -now * 18;
    }
    roundRect(c, card.x, card.y, card.w, card.h, 9);
    c.stroke();
    c.setLineDash([]);
    // A glow that fades out when the state changes, so a new warning catches the eye.
    if (age < 0.7 && (sign || v === "broken" || v === "healthy")) {
      const e = age / 0.7;
      c.save();
      c.globalAlpha = (1 - e) * 0.8;
      c.strokeStyle = v === "broken" ? COLORS.red : v === "healthy" ? COLORS.good : COLORS.amber;
      c.lineWidth = 2 + 4 * (1 - e);
      roundRect(c, card.x - 2 * e, card.y - 2 * e, card.w + 4 * e, card.h + 4 * e, 10);
      c.stroke();
      c.restore();
    }

    // Name on the left, status word and lamp on the right. The lamp blinks faster as the fault grows.
    const head = card.y + (card.h < 44 ? 8.5 : 10.5);
    const { word, color } = statusOf(game, i, v);
    c.textBaseline = "middle";
    const lampX = card.x + card.w - 10;
    c.save();
    c.globalAlpha = sign ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * (3 + 11 * k))) : 1;
    c.fillStyle = color;
    c.beginPath();
    c.arc(lampX, head - 0.5, 3.8, 0, TAU);
    c.fill();
    c.restore();
    c.textAlign = "right";
    c.font = `700 ${card.h < 44 ? 11 : 12}px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    c.fillStyle = color === COLORS.inkDim ? COLORS.muted : color;
    c.fillText(word, lampX - 8, head);
    // On the narrowest phones the name squeezes rather than running into the status.
    const ww = c.measureText(word).width;
    c.textAlign = "left";
    c.fillStyle = COLORS.text;
    c.font = `700 ${card.h < 44 ? 12 : 13.5}px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif`;
    c.fillText(`${i + 1} ${m.spec.label}`, card.x + 7, head, lampX - 14 - ww - card.x - 7);

    // The reading, with a scan or repair shown over it.
    const T = trendRect(r);
    this.drawTrend(game, T, i, v, wide);
    if (game.revealed(i) && v !== "repair") this.drawScan(game, T, i, now);
    else if (target && game.job?.type === "inspect") this.drawScanning(T, now, game.job.stage === "work");
    if (v === "repair" || (target && game.job?.type === "fix")) this.drawRepair(game, T, i, v);

    // Press-and-hold ring, around the machine so the thumb doesn't hide it.
    const box = machineBox(r);
    if (fx.hold && fx.hold.bay === i) {
      const rr = clamp(box.size * 0.6, 28, 60);
      c.lineWidth = 6;
      c.strokeStyle = "rgba(20, 23, 27, 0.75)";
      c.beginPath();
      c.arc(box.cx, box.cy, rr, 0, TAU);
      c.stroke();
      c.lineWidth = 4;
      c.strokeStyle = COLORS.scan;
      c.lineCap = "round";
      c.beginPath();
      c.arc(box.cx, box.cy, rr, -Math.PI / 2, -Math.PI / 2 + TAU * fx.hold.p);
      c.stroke();
      c.lineCap = "butt";
      this.pill("Scan", box.cx, box.cy - rr - 4, 12, COLORS.scan);
    }

    // Tutorial pointer and locked machines.
    if (fx.locked[i]) {
      c.fillStyle = "rgba(20, 23, 27, 0.5)";
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.fill();
    }
    if (fx.point === i) {
      const a = 0.5 + 0.5 * Math.sin(now * 5);
      c.strokeStyle = `rgba(242, 163, 58, ${0.45 + 0.5 * a})`;
      c.lineWidth = 3;
      roundRect(c, r.x + 2 - a, r.y + 2 - a, r.w - 4 + a * 2, r.h - 4 + a * 2, 13);
      c.stroke();
    }
  }

  private pill(text: string, x: number, y: number, size: number, color: string): void {
    const c = this.ctx;
    c.font = `700 ${size}px "Sofia Sans", system-ui, sans-serif`;
    const tw = c.measureText(text).width;
    c.fillStyle = "rgba(20, 23, 27, 0.92)";
    roundRect(c, x - tw / 2 - 10, y - size / 2 - 6, tw + 20, size + 12, (size + 12) / 2);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.stroke();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = color;
    c.fillText(text, x, y + 1);
  }

  /** The live reading of one machine: a scrolling line against its warning and alarm limits. */
  private drawTrend(game: Game, T: Rect, i: number, v: Visible, wide: boolean): void {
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
    const short = wide || T.h < 40;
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
    // The smallest cards have room for the verdict only.
    if (ph < 6) {
      /* no plot */
    } else if (thermal) {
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
    // Under 42 px the time left would touch the bar if it sat below it.
    const compact = T.h < 42;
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

  private drawPopups(l: Layout, now: number, fx: Fx): void {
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
      c.scale(pop * r.k, pop * r.k);
      this.pill(p.text, 0, 0, clamp((r.h / r.k) * 0.12, 14, 17), p.color);
      c.restore();
    }
  }

  private drawBanner(text: string, age: number, l: Layout): void {
    const c = this.ctx;
    const r = l.bays[0]!;
    const w = Math.min(this.width - 40, 340);
    const x = -w / 2;
    const inP = clamp(age / 0.3, 0, 1);
    const outP = clamp((2.4 - age) / 0.3, 0, 1);
    const slide = (1 - (1 - inP) ** 3) * outP;
    const y = -30 + 34 * slide;
    c.save();
    c.translate(l.cx, r.y);
    c.scale(r.k, r.k);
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
    c.fillText(text, 0, y + 20);
    c.restore();
  }
}

/** What a walkdown would find, in words, for the flat view. */
const SIGN_WORD: Record<Kind, string> = { pump: "Leaking", fan: "Guard rattling", gearbox: "Leaking oil", transformer: "Hot spot on tank", inverter: "Smoke from vent" };

/** Where the machine stands in its tap area. */
export function machineBox(r: Bay): { cx: number; cy: number; size: number } {
  const h = r.h - cardHeight(r);
  return { cx: r.x + r.w / 2, cy: r.y + h / 2, size: h };
}

export function cardRect(r: Bay): Rect {
  const h = cardHeight(r);
  const w = Math.min(r.w * 0.9, 260 * r.k);
  return { x: r.x + (r.w - w) / 2, y: r.y + r.h - h, w, h };
}

/** The trend panel inside the card. */
export function trendRect(r: Bay): Rect {
  const card = cardRect(r);
  const top = (card.h < 44 * r.k ? 17 : 21) * r.k;
  const pad = 4 * r.k;
  return { x: card.x + pad, y: card.y + top, w: card.w - pad * 2, h: card.h - top - pad };
}

export function statusOf(game: Game, i: number, v: Visible): { word: string; color: string } {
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
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
