/**
 * 2D canvas renderer: a control-room view of the plant. Calm grey while healthy; colour only when
 * something is wrong. Every sign is motion or shape first; colour and sound only back it up.
 */
import { LOUD_P, VISIBLE_P, type Game, type Kind, type Visible } from "./sim";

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
  const gap = 8;
  const railW = 44;
  const avail = height - top - bottom;
  const h = Math.max(56, (avail - gap * (n - 1)) / n);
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

  draw(game: Game, l: Layout, now: number, fx: Fx): void {
    const c = this.ctx;
    const dt = Math.min(0.1, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = COLORS.bg;
    c.fillRect(0, 0, this.width, this.height);

    // Rail for the technician.
    const first = l.bays[0]!;
    const lastBay = l.bays[l.bays.length - 1]!;
    c.strokeStyle = COLORS.bayLine;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(l.railX, first.y + 10);
    c.lineTo(l.railX, lastBay.y + lastBay.h - 10);
    c.stroke();

    for (let i = 0; i < game.bays; i++) {
      const v = game.visible(i);
      const m = game.machines[i]!;
      const moving = v !== "broken" && v !== "repair";
      const speed = v === "loud" ? 1.25 : 1;
      this.spin[i] = (this.spin[i] ?? i * 0.7) + (moving ? dt * speed : 0);
      this.drawBay(game, l.bays[i]!, i, v, m.d, now, fx);
    }

    this.drawTech(game, l, now);
    this.drawPopups(game, l, now, fx);
    if (fx.banner && now - fx.banner.born < 2.2) this.drawBanner(fx.banner.text, now - fx.banner.born, l);
  }

  private drawBay(game: Game, r: Rect, i: number, v: Visible, d: number, now: number, fx: Fx): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    const kind = m.spec.kind;
    const loud = v === "loud";
    const jolt = Math.max(0, 1 - (now - (fx.jolt[i] ?? -9)) / 0.5);
    let ox = 0;
    let oy = 0;
    if (!fx.reducedMotion && (loud || jolt > 0)) {
      const amp = (loud ? 1.8 : 0) + jolt * 4;
      ox = Math.sin(now * 61 + i) * amp;
      oy = Math.cos(now * 47 + i * 3) * amp * 0.5;
    }
    c.save();
    c.translate(ox, oy);

    // Panel.
    c.fillStyle = COLORS.bay;
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.fill();
    if (loud) {
      c.fillStyle = `rgba(185, 119, 58, ${0.1 + 0.06 * Math.sin(now * 10)})`;
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.fill();
    }
    if (v === "broken") {
      c.fillStyle = `rgba(239, 83, 80, ${0.1 + 0.08 * (Math.sin(now * 7) > 0 ? 1 : 0)})`;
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
    if (queued && !target) c.setLineDash([6, 5]);
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.stroke();
    c.setLineDash([]);
    if (queued && !target) {
      c.strokeStyle = COLORS.amber;
      c.lineWidth = 2;
      c.setLineDash([6, 5]);
      roundRect(c, r.x, r.y, r.w, r.h, 12);
      c.stroke();
      c.setLineDash([]);
    }

    // Machine drawing on the left two thirds.
    const size = Math.min(r.h * 0.74, r.w * 0.34);
    const cx = r.x + 18 + size * 0.7;
    const cy = r.y + r.h / 2 + 4;
    const ink = v === "broken" ? COLORS.inkDim : v === "clear" || loud ? "#a7aeb6" : COLORS.ink;
    c.save();
    c.strokeStyle = ink;
    c.fillStyle = ink;
    c.lineWidth = 2;
    c.lineCap = "round";
    c.lineJoin = "round";
    this.drawMachine(kind, cx, cy, size, this.spin[i] ?? 0, v, now, i);
    c.restore();

    // Label row.
    const label = `${i + 1}  ${m.spec.label}`;
    c.font = `600 ${clamp(r.h * 0.17, 12, 15)}px "IBM Plex Sans", system-ui, sans-serif`;
    c.textBaseline = "top";
    c.textAlign = "left";
    c.fillStyle = COLORS.muted;
    c.fillText(label, r.x + 12, r.y + 8);

    // Status lamp and word on the right.
    const { word, color } = statusOf(game, i, v);
    const lampX = r.x + r.w - 18;
    const lampY = r.y + 18;
    const blink = loud ? Math.sin(now * 14) > 0 : v === "broken" ? Math.sin(now * 7) > 0 : true;
    c.beginPath();
    c.arc(lampX, lampY, 6, 0, TAU);
    c.fillStyle = blink ? color : COLORS.bayLine;
    c.fill();
    c.font = `600 ${clamp(r.h * 0.16, 12, 15)}px "IBM Plex Mono", ui-monospace, monospace`;
    c.textAlign = "right";
    c.fillStyle = color === COLORS.inkDim ? COLORS.muted : color;
    c.fillText(word, lampX - 14, r.y + 10);

    // Scan overlay: analyser screen across the right side.
    if (game.revealed(i)) this.drawScan(game, r, i, now);

    // Repair progress.
    if (v === "repair") {
      const p = 1 - m.repairLeft / Math.max(0.001, m.repairTotal);
      const bw = r.w - 24;
      c.fillStyle = COLORS.bayLine;
      roundRect(c, r.x + 12, r.y + r.h - 12, bw, 5, 2.5);
      c.fill();
      c.fillStyle = COLORS.amber;
      roundRect(c, r.x + 12, r.y + r.h - 12, bw * clamp(p, 0, 1), 5, 2.5);
      c.fill();
    }

    // Press-and-hold ring.
    if (fx.hold && fx.hold.bay === i) {
      const rr = Math.min(28, r.h * 0.3);
      const hx = r.x + r.w - rr - 18;
      const hy = r.y + r.h / 2 + 8;
      c.strokeStyle = COLORS.bayLine;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(hx, hy, rr, 0, TAU);
      c.stroke();
      c.strokeStyle = COLORS.scan;
      c.beginPath();
      c.arc(hx, hy, rr, -Math.PI / 2, -Math.PI / 2 + TAU * fx.hold.p);
      c.stroke();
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
      roundRect(c, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 15);
      c.stroke();
    }
    c.restore();
    void d;
  }

  private drawMachine(kind: Kind, cx: number, cy: number, s: number, spin: number, v: Visible, now: number, i: number): void {
    const c = this.ctx;
    const sign = v === "clear" || v === "loud";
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
            c.globalAlpha = (1 - ph) * 0.8;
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
        const wob = sign ? (loud ? 0.16 : 0.09) * r : 0;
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
            c.globalAlpha = (1 - ph) * 0.85;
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
          const flick = Math.sin(now * 37 + i) > (loud ? -0.2 : 0.55);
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
        if (sign) level = 0.55 + 0.2 * Math.sin(now * (loud ? 13 : 5)) + (Math.sin(now * 31) > 0.7 ? -0.25 : 0);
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

  private drawScan(game: Game, r: Rect, i: number, now: number): void {
    const c = this.ctx;
    const m = game.machines[i]!;
    const left = m.revealUntil - game.t;
    const alpha = clamp(left / 0.5, 0, 1);
    const x0 = r.x + r.w * 0.5;
    const w = r.w * 0.5 - 18;
    const y0 = r.y + r.h * 0.38;
    const h = r.h * 0.5;
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = "rgba(16, 24, 34, 0.85)";
    roundRect(c, x0, y0, w, h, 6);
    c.fill();
    c.strokeStyle = COLORS.scan;
    c.lineWidth = 1;
    roundRect(c, x0, y0, w, h, 6);
    c.stroke();
    const severity = m.defect ? 0.25 + m.d * 0.75 : m.broken ? 1 : 0;
    const thermal = m.spec.kind === "transformer" || m.spec.kind === "inverter";
    c.beginPath();
    if (thermal) {
      // Thermal map: a hot spot that grows with the fault.
      const g = c.createRadialGradient(x0 + w * 0.65, y0 + h / 2, 1, x0 + w * 0.65, y0 + h / 2, h * (0.3 + severity * 0.6));
      g.addColorStop(0, severity > 0 ? `rgba(108, 182, 255, ${0.35 + severity * 0.6})` : "rgba(108, 182, 255, 0.15)");
      g.addColorStop(1, "rgba(108, 182, 255, 0)");
      c.fillStyle = g;
      c.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
    } else {
      // Vibration trace with spikes that grow with the fault.
      c.strokeStyle = COLORS.scan;
      c.lineWidth = 1.5;
      const mid = y0 + h / 2;
      for (let k = 0; k <= 60; k++) {
        const t = k / 60;
        const base = Math.sin(t * 30 + now * 12) * h * 0.08;
        const spike = severity > 0 && (k + Math.floor(now * 20)) % 9 === 0 ? (h * 0.38 * severity) * (k % 2 ? 1 : -1) : 0;
        const x = x0 + 4 + t * (w - 8);
        if (k === 0) c.moveTo(x, mid + base + spike);
        else c.lineTo(x, mid + base + spike);
      }
      c.stroke();
    }
    c.font = `600 11px "IBM Plex Mono", ui-monospace, monospace`;
    c.fillStyle = COLORS.scan;
    c.textAlign = "left";
    c.textBaseline = "top";
    c.fillText(thermal ? "THERMAL" : "VIBRATION", x0 + 6, y0 + 4);
    c.restore();
  }

  private drawTech(game: Game, l: Layout, now: number): void {
    const c = this.ctx;
    const pos = game.techPos;
    const lo = Math.floor(pos);
    const hi = Math.min(l.bays.length - 1, lo + 1);
    const f = pos - lo;
    const yc = (b: Rect) => b.y + b.h / 2;
    const y = yc(l.bays[lo]!) * (1 - f) + yc(l.bays[hi]!) * f;
    const x = l.railX;
    const walking = game.job?.stage === "walk";
    const working = game.job?.stage === "work";
    c.save();
    c.fillStyle = COLORS.amber;
    c.strokeStyle = COLORS.amber;
    c.lineWidth = 3;
    c.lineCap = "round";
    // Legs.
    const step = walking ? Math.sin(now * 22) * 4 : 0;
    line(c, x, y + 6, x - 4 + step, y + 16);
    line(c, x, y + 6, x + 4 - step, y + 16);
    // Body.
    roundRect(c, x - 6, y - 8, 12, 15, 4);
    c.fill();
    // Head and hard hat.
    c.fillStyle = "#d9b48a";
    c.beginPath();
    c.arc(x, y - 13, 4.5, 0, TAU);
    c.fill();
    c.fillStyle = COLORS.amber;
    c.beginPath();
    c.arc(x, y - 15, 6.5, Math.PI, 0);
    c.fill();
    c.fillRect(x - 8.5, y - 15.5, 17, 2.5);
    // Wrench while working.
    if (working) {
      const a = Math.sin(now * 14) * 0.6;
      c.translate(x + 12, y - 2);
      c.rotate(a);
      c.lineWidth = 2.5;
      line(c, 0, 0, 10, 0);
      c.beginPath();
      c.arc(11, 0, 3, 0, TAU);
      c.stroke();
    }
    c.restore();
  }

  private drawPopups(game: Game, l: Layout, now: number, fx: Fx): void {
    const c = this.ctx;
    fx.popups = fx.popups.filter((p) => now - p.born < 1.2);
    for (const p of fx.popups) {
      const r = l.bays[p.bay];
      if (!r) continue;
      const age = now - p.born;
      c.save();
      c.globalAlpha = clamp(1.4 - age * 1.2, 0, 1);
      c.font = `600 ${clamp(r.h * 0.22, 15, 20)}px "IBM Plex Sans", system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      const x = r.x + r.w * 0.68;
      const y = r.y + r.h * 0.62 - age * 22;
      c.lineWidth = 4;
      c.strokeStyle = COLORS.bg;
      c.strokeText(p.text, x, y);
      c.fillStyle = p.color;
      c.fillText(p.text, x, y);
      c.restore();
    }
    void game;
  }

  private drawBanner(text: string, age: number, l: Layout): void {
    const c = this.ctx;
    const r = l.bays[0]!;
    const w = Math.min(this.width - 40, 340);
    const x = (this.width - w) / 2;
    const y = r.y + 4;
    c.save();
    c.globalAlpha = clamp(Math.min(age * 4, (2.2 - age) * 3), 0, 1);
    c.fillStyle = "rgba(20, 23, 27, 0.92)";
    roundRect(c, x, y, w, 40, 10);
    c.fill();
    c.strokeStyle = COLORS.amber;
    c.lineWidth = 1.5;
    roundRect(c, x, y, w, 40, 10);
    c.stroke();
    c.font = `600 15px "IBM Plex Sans", system-ui, sans-serif`;
    c.fillStyle = COLORS.text;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, this.width / 2, y + 20);
    c.restore();
  }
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
