/**
 * The plant's 3D models, built from simple shapes. One unit is roughly a metre and a half.
 * Healthy equipment stays in muted paint; amber and red are kept for warnings, so they always mean something.
 */
import { Geo, GLOW, FLOOR, chain, move, turn, type V3 } from "./gl";
import type { Kind } from "./sim";

const STEEL = "#aeb6bd";
const DARK = "#3b4249";
const FRAME = "#59626b";
const PLINTH = "#7d8286";
const TAU = Math.PI * 2;

export interface Rotor {
  geo: Geo;
  /** Pivot in the machine's own space. */
  at: V3;
  axis: "x" | "y" | "z";
  /** Radians per second at full speed. */
  speed: number;
  /** Starting angle, so meshed gears line up. */
  phase?: number;
}
export interface MachineModel {
  body: Geo;
  rotors: Rotor[];
  /** Fan only: the guard, which can work loose. */
  guard?: Geo;
  /** Where each effect starts, in the machine's own space. */
  smoke: V3;
  leak: V3;
  spark: V3;
  lamp: V3;
}

function base(g: Geo, w: number, d: number): void {
  g.box(0, 0, 0, w, 0.1, d, PLINTH, 0.08, 0.025);
}
function mast(g: Geo, x: number, z: number, h: number): V3 {
  g.cyl("y", x, h / 2, z, 0.022, 0.022, h, STEEL, 0.6, 8);
  g.cyl("y", x, h - 0.01, z, 0.055, 0.055, 0.04, DARK, 0.3, 10);
  return [x, h, z];
}
function flange(g: Geo, axis: "x" | "y" | "z", x: number, y: number, z: number, r: number, col: string): void {
  g.cyl(axis, x, y, z, r, r, 0.05, col, 0.45, 18);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    const [u, v] = [Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78];
    const p: V3 = axis === "x" ? [x, y + u, z + v] : axis === "y" ? [x + u, y, z + v] : [x + u, y + v, z];
    g.cyl(axis, p[0], p[1], p[2], 0.022, 0.022, 0.09, STEEL, 0.8, 6);
  }
}
/** A foot-mounted electric motor lying along x. */
function motor(g: Geo, cx: number, y: number, len: number, r: number, col: string): void {
  g.cyl("x", cx, y, 0, r, r, len, col, 0.3, 20);
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * TAU;
    if (Math.sin(a) < -0.75) continue;
    const keep = g.at;
    g.at = chain(keep, move(cx, y, 0), turn("x", a));
    g.box(0, r - 0.01, 0, len * 0.8, 0.045, 0.016, col, 0.3, 0.004);
    g.at = keep;
  }
  g.cyl("x", cx - len / 2 - 0.05, y, 0, r * 0.94, r * 1.02, 0.12, DARK, 0.25, 20);
  g.cyl("x", cx + len / 2 + 0.02, y, 0, r * 0.98, r * 0.7, 0.06, col, 0.35, 20);
  g.box(cx, y + r * 0.86, 0.02, len * 0.32, 0.15, 0.2, FRAME, 0.25);
  for (const s of [-1, 1]) g.box(cx + s * len * 0.28, 0.16, 0, 0.12, y - r * 0.55 - 0.16, r * 1.7, col, 0.25);
}

function pump(): MachineModel {
  const g = new Geo();
  const paint = "#4d7391";
  const y = 0.48;
  base(g, 2.3, 0.95);
  for (const z of [-0.26, 0.26]) g.box(-0.05, 0.1, z, 2.05, 0.09, 0.12, FRAME, 0.3);
  motor(g, -0.62, y, 0.72, 0.25, paint);
  // Bearing housing, then the volute with its suction and discharge nozzles.
  g.box(0.2, 0.17, 0, 0.16, 0.26, 0.24, paint, 0.3);
  g.cyl("x", 0.2, y, 0, 0.13, 0.13, 0.24, paint, 0.35, 16);
  g.cyl("x", 0.55, y, 0, 0.36, 0.36, 0.2, paint, 0.4, 26);
  g.torus("x", 0.55, y, 0, 0.33, 0.115, paint, 0.4, 26, 8);
  g.box(0.55, 0.14, 0, 0.2, 0.12, 0.5, paint, 0.3);
  g.cyl("x", 0.76, y, 0, 0.17, 0.14, 0.26, paint, 0.4, 18);
  flange(g, "x", 0.91, y, 0, 0.23, STEEL);
  g.cyl("x", 1.03, y, 0, 0.13, 0.13, 0.2, STEEL, 0.55, 18);
  flange(g, "x", 1.13, y, 0, 0.21, STEEL);
  g.cyl("y", 0.55, 0.96, -0.3, 0.115, 0.1, 0.36, paint, 0.4, 18);
  flange(g, "y", 0.55, 1.14, -0.3, 0.19, STEEL);
  g.cyl("y", 0.55, 1.28, -0.3, 0.1, 0.1, 0.24, STEEL, 0.55, 16);
  // Pressure gauge.
  g.cyl("y", 0.76, 0.72, 0.02, 0.012, 0.012, 0.2, STEEL, 0.6, 6);
  g.cyl("z", 0.76, 0.86, 0.02, 0.075, 0.075, 0.04, DARK, 0.4, 14);
  g.cyl("z", 0.76, 0.86, 0.045, 0.06, 0.06, 0.01, "#dfe3e6", 0.2, 14);
  // Half guard behind the coupling, so the turning parts stay in view.
  g.box(-0.06, 0.2, -0.24, 0.3, 0.55, 0.02, "#6f7a83", 0.4, 0.005);
  g.box(-0.06, 0.74, -0.13, 0.3, 0.02, 0.24, "#6f7a83", 0.4, 0.005);
  const r = new Geo();
  r.cyl("x", 0, 0, 0, 0.05, 0.05, 0.5, STEEL, 0.9, 12);
  for (const x of [-0.06, 0.05]) r.cyl("x", x, 0, 0, 0.15, 0.15, 0.075, "#c3cad0", 0.85, 18);
  for (let k = 0; k < 5; k++) r.cyl("x", 0, Math.cos((k / 5) * TAU) * 0.11, Math.sin((k / 5) * TAU) * 0.11, 0.026, 0.026, 0.26, k ? DARK : "#eef1f3", 0.5, 6);
  return { body: g, rotors: [{ geo: r, at: [-0.05, y, 0], axis: "x", speed: 9 }], smoke: [0, 0.65, 0], leak: [0.33, 0.36, 0.2], spark: [0.05, y, 0.15], lamp: mast(g, -1.02, -0.36, 1.15) };
}

function fan(): MachineModel {
  const g = new Geo();
  const paint = "#87949c";
  const y = 0.92;
  const R = 0.62;
  base(g, 1.7, 1.05);
  for (const s of [-1, 1]) {
    g.box(s * 0.56, 0.1, 0, 0.12, 0.52, 0.5, FRAME, 0.3);
    g.box(s * 0.56, 0.1, 0, 0.26, 0.05, 0.62, FRAME, 0.3);
  }
  g.cyl("z", 0, y, 0, R + 0.03, R + 0.03, 0.46, paint, 0.4, 32, true);
  g.cyl("z", 0, y, 0, R, R, 0.46, "#515a62", 0.25, 32, true);
  for (const z of [-0.23, 0.23]) g.torus("z", 0, y, z, R + 0.03, 0.045, paint, 0.45, 32, 6);
  // Motor on struts behind the wheel.
  g.cyl("z", 0, y, -0.22, 0.2, 0.2, 0.36, "#55707e", 0.35, 18);
  for (let k = 0; k < 3; k++) {
    const keep = g.at;
    g.at = chain(keep, move(0, y, -0.18), turn("z", (k / 3) * TAU + 0.5));
    g.box(0, 0.18, 0, 0.05, R - 0.18, 0.05, FRAME, 0.3, 0.01);
    g.at = keep;
  }
  const r = new Geo();
  for (let k = 0; k < 6; k++) {
    // Each blade twists from root to tip.
    for (let s = 0; s < 4; s++) {
      r.at = chain(turn("z", (k / 6) * TAU), move(0, 0.12 + s * 0.115, 0), turn("y", 0.95 - s * 0.13));
      r.box(0, 0, 0, 0.19 + s * 0.022, 0.125, 0.022, k ? "#c5cdd3" : "#eef1f3", 0.55, 0.006);
    }
  }
  r.at = move(0, 0, 0);
  r.cyl("z", 0, 0, 0.02, 0.15, 0.13, 0.18, "#7c8992", 0.5, 18);
  r.ball(0, 0, 0.1, 0.13, "#7c8992", 0.5, 1, 14);
  const guard = new Geo();
  for (const q of [0.2, 0.36, 0.52, 0.64]) guard.torus("z", 0, y, 0.29, q, 0.011, "#d3d9de", 0.7, 30, 4);
  for (let k = 0; k < 8; k++) {
    guard.at = chain(move(0, y, 0.29), turn("z", (k / 8) * TAU));
    guard.box(0, 0.2, 0, 0.018, 0.45, 0.018, "#d3d9de", 0.7, 0.003);
  }
  return { body: g, rotors: [{ geo: r, at: [0, y, 0.06], axis: "z", speed: 5.5 }], guard, smoke: [0, y + 0.2, 0.1], leak: [0, 0.4, 0.3], spark: [0, y, 0.3], lamp: mast(g, -0.76, -0.4, 1.35) };
}

function gearbox(): MachineModel {
  const g = new Geo();
  const paint = "#5d7f78";
  const inside = "#23292d";
  const y = 0.62;
  base(g, 2.2, 1.0);
  // Case built round a front window, so the gears can be seen turning.
  g.box(0, 0.1, -0.3, 1.55, 1.05, 0.12, paint, 0.35);
  g.box(0, 0.1, 0.02, 1.55, 0.13, 0.62, paint, 0.35);
  g.box(0, 1.03, 0.02, 1.55, 0.13, 0.62, paint, 0.35);
  for (const s of [-1, 1]) g.box(s * 0.715, 0.1, 0.02, 0.12, 1.05, 0.62, paint, 0.35);
  g.box(0, 0.23, -0.225, 1.3, 0.8, 0.02, inside, 0.1, 0);
  // Split line and its bolts.
  g.box(0, 0.98, 0.02, 1.68, 0.06, 0.74, paint, 0.4);
  for (let k = 0; k < 7; k++) g.cyl("y", -0.72 + k * 0.24, 1.06, 0.35, 0.028, 0.028, 0.06, STEEL, 0.8, 6);
  g.box(0, 0.1, 0.02, 1.72, 0.07, 0.76, paint, 0.35);
  // Breather, lifting eyes, sight glass.
  g.cyl("y", 0.25, 1.22, 0, 0.05, 0.05, 0.16, STEEL, 0.6, 12);
  g.cyl("y", 0.25, 1.31, 0, 0.08, 0.06, 0.05, DARK, 0.4, 12);
  for (const s of [-1, 1]) g.torus("z", s * 0.5, 1.19, 0, 0.055, 0.018, STEEL, 0.6, 12, 5);
  g.cyl("z", 0.72, 0.35, 0.34, 0.05, 0.05, 0.03, "#c9a765", 0.7, 12);
  // Input and output shafts out of each side.
  for (const [s, r] of [[-1, 0.075], [1, 0.1]] as const) {
    g.cyl("x", s * 0.84, y, -0.1, r + 0.07, r + 0.07, 0.12, paint, 0.4, 16);
    g.cyl("x", s * 0.98, y, -0.1, r, r, 0.26, STEEL, 0.85, 14);
  }
  // Pitch radii 0.36 and 0.21 with 18 and 10.5 teeth would not mesh, so use 20 and 12 on one pitch.
  const big = new Geo().gear(0, 0, 0, 0.375, 20, 0.2, "#b9c1c7");
  big.cyl("z", 0, 0, 0.04, 0.1, 0.1, 0.24, "#7f8a92", 0.8, 14);
  for (let k = 0; k < 5; k++) big.cyl("z", Math.cos((k / 5) * TAU) * 0.2, Math.sin((k / 5) * TAU) * 0.2, 0.05, 0.05, 0.05, 0.12, inside, 0.1, 10);
  const small = new Geo().gear(0, 0, 0, 0.232, 12, 0.2, "#cbd2d7");
  small.cyl("z", 0, 0, 0.04, 0.07, 0.07, 0.24, "#7f8a92", 0.8, 14);
  small.box(0.11, -0.012, 0.1, 0.07, 0.024, 0.02, inside, 0.1, 0);
  return {
    body: g,
    rotors: [
      { geo: big, at: [-0.23, y, 0.02], axis: "z", speed: 2.4 },
      { geo: small, at: [0.345, y, 0.02], axis: "z", speed: -4, phase: Math.PI / 12 },
    ],
    smoke: [0.25, 1.35, 0],
    leak: [0.35, 0.18, 0.42],
    spark: [0.1, y, 0.3],
    lamp: mast(g, -0.98, -0.38, 1.4),
  };
}

function bushing(g: Geo, x: number, y: number, z: number): void {
  g.cyl("y", x, y + 0.03, z, 0.085, 0.085, 0.06, FRAME, 0.4, 12);
  for (let k = 0; k < 5; k++) g.cyl("y", x, y + 0.1 + k * 0.062, z, 0.082 - k * 0.006, 0.045, 0.058, "#a9794f", 0.65, 14);
  g.cyl("y", x, y + 0.42, z, 0.02, 0.02, 0.1, STEEL, 0.9, 8);
  g.ball(x, y + 0.48, z, 0.035, STEEL, 0.9, 1, 8);
}

function transformer(): MachineModel {
  const g = new Geo();
  const paint = "#79857d";
  base(g, 2.3, 1.15);
  for (const z of [-0.25, 0.25]) g.box(0, 0.1, z, 1.3, 0.07, 0.1, FRAME, 0.3);
  g.box(0, 0.17, 0, 1.15, 0.72, 0.62, paint, 0.3, 0.03);
  g.box(0, 0.88, 0, 1.25, 0.05, 0.72, paint, 0.35);
  for (let k = 0; k < 6; k++) g.cyl("y", -0.55 + k * 0.22, 0.94, 0.33, 0.02, 0.02, 0.04, STEEL, 0.8, 6);
  // Radiator banks on both ends.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) g.box(s * 0.79, 0.24, -0.27 + k * 0.09, 0.26, 0.56, 0.026, paint, 0.35, 0.008);
    for (const y of [0.29, 0.72]) g.cyl("z", s * 0.68, y, 0, 0.035, 0.035, 0.6, paint, 0.35, 8);
  }
  // Oil conservator above the tank.
  g.cyl("x", -0.05, 1.32, -0.34, 0.14, 0.14, 0.95, paint, 0.35, 18);
  for (const x of [-0.4, 0.3]) g.box(x, 0.92, -0.34, 0.05, 0.3, 0.05, FRAME, 0.3, 0.01);
  g.cyl("x", 0.435, 1.32, -0.34, 0.08, 0.08, 0.03, "#dfe3e6", 0.3, 12);
  for (const x of [-0.36, 0, 0.36]) bushing(g, x, 0.92, 0.12);
  // Nameplate and temperature dial on the front.
  g.box(-0.3, 0.6, 0.315, 0.2, 0.13, 0.012, "#c8ced2", 0.6, 0.003);
  g.cyl("z", 0.42, 0.72, 0.33, 0.07, 0.07, 0.03, DARK, 0.4, 14);
  g.cyl("z", 0.42, 0.72, 0.348, 0.055, 0.055, 0.008, "#dfe3e6", 0.2, 14);
  g.cyl("z", 0.15, 0.43, 0.34, 0.185, 0.185, 0.07, DARK, 0.3, 22);
  g.torus("z", 0.15, 0.43, 0.39, 0.18, 0.014, STEEL, 0.6, 22, 5);
  // Cooling fan: it runs whenever the transformer is loaded.
  const r = new Geo();
  for (let k = 0; k < 5; k++) {
    r.at = chain(turn("z", (k / 5) * TAU), move(0, 0.03, 0), turn("y", 0.6));
    r.box(0, 0, 0, 0.09, 0.125, 0.012, k ? "#b9c1c7" : "#eef1f3", 0.5, 0.003);
  }
  r.at = move(0, 0, 0);
  r.cyl("z", 0, 0, 0, 0.04, 0.04, 0.05, STEEL, 0.6, 10);
  return { body: g, rotors: [{ geo: r, at: [0.15, 0.43, 0.39], axis: "z", speed: 7 }], smoke: [0.36, 1.35, 0.12], leak: [-0.3, 0.2, 0.33], spark: [0.36, 1.4, 0.12], lamp: mast(g, -1.05, 0.38, 1.3) };
}

function inverter(): MachineModel {
  const g = new Geo();
  const paint = "#b4bcc1";
  base(g, 2.0, 1.0);
  g.box(0, 0.1, 0, 1.7, 0.08, 0.72, FRAME, 0.3);
  g.box(0, 0.18, 0, 1.65, 1.1, 0.68, paint, 0.35, 0.03);
  g.box(0, 1.28, 0, 1.75, 0.05, 0.78, "#98a1a7", 0.35);
  // Doors, handles, louvres.
  for (const x of [-0.55, 0, 0.55]) {
    g.box(x, 0.23, 0.345, 0.51, 1.0, 0.02, "#bfc7cc", 0.4, 0.008);
    g.box(x + 0.2, 0.68, 0.365, 0.025, 0.14, 0.03, DARK, 0.5, 0.005);
    for (let k = 0; k < 5; k++) g.box(x - 0.03, 0.3 + k * 0.05, 0.36, 0.32, 0.022, 0.02, "#6e777e", 0.3, 0.004);
  }
  // Screen, dark until the live bar is drawn over it.
  g.box(-0.03, 0.88, 0.36, 0.36, 0.2, 0.015, "#12171b", 0.7, 0.004);
  // DC and AC conduits into the side.
  for (const z of [-0.18, 0, 0.18]) {
    g.cyl("y", 0.94, 0.32, z, 0.035, 0.035, 0.44, STEEL, 0.5, 10);
    g.cyl("x", 0.88, 0.54, z, 0.035, 0.035, 0.12, STEEL, 0.5, 10);
  }
  // Roof exhaust: the fan turns in an open cowl.
  g.cyl("y", 0.4, 1.38, 0, 0.27, 0.27, 0.12, "#8b959c", 0.4, 24, true);
  g.cyl("y", 0.4, 1.335, 0, 0.26, 0.26, 0.01, "#20262a", 0.1, 24);
  g.torus("y", 0.4, 1.44, 0, 0.27, 0.02, STEEL, 0.5, 24, 5);
  g.box(-0.45, 1.33, 0, 0.42, 0.1, 0.4, "#8b959c", 0.3);
  const r = new Geo();
  for (let k = 0; k < 5; k++) {
    r.at = chain(turn("y", (k / 5) * TAU), move(0.13, 0, 0), turn("x", 0.5));
    r.box(0, 0, 0, 0.2, 0.014, 0.11, k ? "#cfd6da" : "#ffffff", 0.5, 0.004);
  }
  r.at = move(0, 0, 0);
  r.cyl("y", 0, 0, 0, 0.05, 0.05, 0.05, DARK, 0.5, 10);
  return { body: g, rotors: [{ geo: r, at: [0.4, 1.4, 0], axis: "y", speed: 6 }], smoke: [-0.45, 1.45, 0.1], leak: [0, 0.2, 0.4], spark: [-0.45, 1.4, 0.1], lamp: mast(g, -0.93, 0.36, 1.45) };
}

export const MODELS: Record<Kind, () => MachineModel> = { pump, fan, gearbox, transformer, inverter };

/** Warning lamp dome, tinted by the machine's state. */
export function lampDome(): Geo {
  return new Geo().cyl("y", 0, 0.05, 0, 0.055, 0.055, 0.09, "#ffffff", GLOW, 12).ball(0, 0.095, 0, 0.055, "#ffffff", GLOW, 0.7, 10);
}
/** A unit bar growing to the right, for the inverter screen. */
export function screenBar(): Geo {
  return new Geo().box(0.5, 0, 0, 1, 1, 1, "#9fd8c4", GLOW, 0);
}
/** A unit disc on the floor, for spilled water and oil. */
export function puddle(): Geo {
  return new Geo().cyl("y", 0, 0, 0, 1, 1, 0.01, "#ffffff", 1, 24);
}

/** The technician: body parts pivot at the origin, so they can swing. */
export function technician(): { torso: Geo; arm: Geo; leg: Geo; wrench: Geo; scanner: Geo } {
  const vest = "#f0a030";
  const skin = "#c99b72";
  const torso = new Geo();
  torso.box(0, 0.52, 0, 0.3, 0.36, 0.19, vest, 0.15, 0.05);
  for (const y of [0.6, 0.74]) torso.box(0, y, 0, 0.31, 0.03, 0.2, "#eceadb", 0.7, 0.01);
  torso.box(0, 0.46, 0, 0.26, 0.09, 0.17, "#34414e", 0.15, 0.03);
  torso.cyl("y", 0, 0.9, 0, 0.05, 0.05, 0.08, skin, 0.2, 10);
  torso.ball(0, 1.02, 0, 0.105, skin, 0.2, 1.1, 14);
  torso.ball(0, 1.06, 0, 0.13, "#f4f1e8", 0.6, 0.85, 14);
  torso.cyl("y", 0, 1.06, 0.03, 0.155, 0.15, 0.018, "#f4f1e8", 0.6, 18);
  const arm = new Geo();
  arm.cyl("y", 0, -0.14, 0, 0.042, 0.052, 0.28, vest, 0.15, 10);
  arm.cyl("y", 0, -0.32, 0, 0.035, 0.04, 0.12, "#34414e", 0.15, 10);
  arm.ball(0, -0.4, 0, 0.045, "#e6e0cf", 0.2, 1, 8);
  const leg = new Geo();
  leg.cyl("y", 0, -0.21, 0, 0.055, 0.075, 0.42, "#34414e", 0.15, 10);
  leg.box(0, -0.48, 0.035, 0.11, 0.09, 0.2, "#1e2327", 0.3, 0.02);
  const wrench = new Geo();
  wrench.box(0, -0.42, 0.14, 0.035, 0.035, 0.3, "#d5dbe0", 0.9, 0.008);
  wrench.torus("x", 0, -0.4, 0.32, 0.05, 0.02, "#d5dbe0", 0.9, 10, 5);
  const scanner = new Geo();
  scanner.box(0, -0.46, 0.08, 0.09, 0.15, 0.06, "#20262c", 0.4, 0.015);
  scanner.box(0, -0.42, 0.112, 0.065, 0.075, 0.006, "#6cb6ff", GLOW, 0);
  return { torso, arm, leg, wrench, scanner };
}

/** Floor, walkway and one marked pad under each machine. */
export function ground(pads: { x: number; z: number; yaw: number; s: number }[], aisle: number, near: number, far: number): Geo {
  const g = new Geo();
  g.box(0, -0.2, -20, 90, 0.2, 110, "#3f454a", FLOOR, 0);
  const len = near - far;
  if (aisle > 0) {
  const mid = (near + far) / 2;
  g.box(0, 0, mid, aisle * 2, 0.012, len, "#4b5257", FLOOR, 0);
  for (const s of [-1, 1]) g.box(s * aisle, 0.004, mid, 0.05, 0.012, len, "#c9c6b4", 0.1, 0);
  }
  for (const p of pads) {
    g.at = chain(move(p.x, 0, p.z), turn("y", p.yaw), move(0, 0, 0));
    for (const s of [-1, 1]) {
      g.box(0, 0.002, s * 0.76 * p.s, 2.72 * p.s, 0.012, 0.045, "#a9a894", 0.1, 0);
      g.box(s * 1.36 * p.s, 0.002, 0, 0.045, 0.012, 1.56 * p.s, "#a9a894", 0.1, 0);
    }
    g.at = move(0, 0, 0);
  }
  return g;
}

function solarTable(g: Geo, x: number, z: number, w: number): void {
  const keep = g.at;
  for (const s of [-1, 1]) g.box(x + s * w * 0.35, 0, z, 0.05, 0.34, 0.05, FRAME, 0.3, 0);
  g.at = chain(keep, move(x, 0.42, z), turn("x", 0.42));
  g.box(0, -0.02, 0, w, 0.035, 0.98, "#8d969d", 0.4, 0);
  const n = Math.round(w / 0.55);
  for (let k = 0; k < n; k++)
    for (const s of [-1, 1]) g.tile(-w / 2 + ((k + 0.5) * w) / n, 0.024, s * 0.24, w / n - 0.03, 0.45, "#22395a", 0.85);
  g.at = keep;
}

/** Everything behind the machines. z = 0 is just behind the last machine and the yard runs away from the viewer. */
export function yard(): Geo {
  const g = new Geo();
  // Pipe rack across the back of the machine hall.
  for (let x = -21; x <= 21; x += 2.1) {
    for (const z of [-0.9, -1.5]) g.box(x, 0, z, 0.09, 1.25, 0.09, FRAME, 0.3, 0.01);
    g.box(x, 1.25, -1.2, 0.09, 0.08, 0.8, FRAME, 0.3, 0.01);
  }
  for (const [z, r, c] of [[-0.95, 0.1, "#8ea0a8"], [-1.2, 0.065, "#a9a08a"], [-1.42, 0.08, "#6f8a84"]] as const) g.cyl("x", 0, 1.33 + r, z, r, r, 44, c, 0.5, 10);
  // Control building.
  g.box(-3.3, 0, -4.6, 3.4, 1.7, 1.9, "#7f8890", 0.12, 0.03);
  g.box(-3.3, 1.7, -4.6, 3.6, 0.1, 2.1, "#5c656d", 0.15);
  for (let k = 0; k < 5; k++) g.box(-4.6 + k * 0.62, 0.85, -3.64, 0.44, 0.42, 0.02, "#d9c79a", GLOW, 0);
  g.box(-1.95, 0, -3.64, 0.4, 0.9, 0.03, "#4a535b", 0.3, 0);
  g.box(-4, 1.8, -4.8, 0.8, 0.3, 0.6, "#8f989f", 0.25);
  g.cyl("y", -2.4, 2.1, -4.9, 0.03, 0.02, 0.8, STEEL, 0.5, 6);
  // Storage tanks with stairs and rails.
  for (const [x, z, r, h] of [[2.4, -4.2, 0.95, 1.5], [4.7, -4.9, 1.15, 1.9]] as const) {
    g.cyl("y", x, h / 2, z, r, r, h, "#a3acb1", 0.35, 30);
    g.cyl("y", x, h + 0.09, z, r, 0.1, 0.18, "#959ea4", 0.3, 30);
    for (const y of [0.35, 0.68]) g.torus("y", x, h * y, z, r, 0.02, "#7f888e", 0.3, 30, 4);
    g.torus("y", x, h + 0.28, z, r * 0.96, 0.015, STEEL, 0.5, 30, 4);
    for (let k = 0; k < 9; k++) {
      const a = 0.4 + k * 0.17;
      g.box(x + Math.cos(a) * (r + 0.1), (k / 9) * h, z + Math.sin(a) * (r + 0.1), 0.2, 0.03, 0.14, STEEL, 0.4, 0);
    }
  }
  // Battery containers.
  for (let k = 0; k < 9; k++) {
    const x = -13.2 + k * 3.3;
    g.box(x, 0.08, -8.2, 2.5, 1.05, 1.0, "#a7afb4", 0.25, 0.02);
    for (let j = 0; j < 4; j++) g.box(x - 0.9 + j * 0.6, 0.18, -7.69, 0.5, 0.8, 0.02, "#939ca2", 0.3, 0);
    g.box(x + 0.9, 1.13, -8.2, 0.5, 0.18, 0.7, "#838c92", 0.3, 0);
  }
  // Solar rows, then more on both sides for wide screens.
  for (let r = 0; r < 6; r++) for (let k = -4; k <= 4; k++) solarTable(g, k * 4.1, -11.2 - r * 1.75, 3.7);
  for (const s of [-1, 1]) for (let r = 0; r < 4; r++) solarTable(g, s * 11.5, -3 - r * 1.4, 5);
  return g;
}

export const TURBINES: V3[] = [
  [-3.9, 0, -9.7],
  [3.3, 0, -12.9],
  [-13, 0, -14],
  [13, 0, -11],
];
export const HUB = 4;
export function turbineTower(): Geo {
  const g = new Geo();
  g.cyl("y", 0, HUB / 2, 0, 0.17, 0.09, HUB, "#c9cfd3", 0.3, 14);
  g.box(0, HUB - 0.12, -0.1, 0.24, 0.24, 0.62, "#c9cfd3", 0.3, 0.06);
  return g;
}
export function turbineRotor(): Geo {
  const g = new Geo();
  g.ball(0, 0, 0, 0.14, "#d6dbde", 0.3, 1, 10);
  for (let k = 0; k < 3; k++) {
    for (let s = 0; s < 5; s++) {
      g.at = chain(turn("z", (k / 3) * TAU), move(0, 0.1 + s * 0.38, 0), turn("y", 0.5 - s * 0.1));
      g.box(0, 0, 0, 0.2 - s * 0.033, 0.39, 0.03, "#d6dbde", 0.3, 0);
    }
  }
  return g;
}
