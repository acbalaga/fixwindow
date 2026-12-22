/** The results-screen P-F curve, with every fix of the shift as a dot. Built as SVG elements (no inline styles, CSP-safe). */
import type { FixRecord, Outcome } from "./sim";
import { LOUD_P, VISIBLE_P } from "./sim";

const NS = "http://www.w3.org/2000/svg";
export const OUTCOME_COLOR: Record<Outcome, string> = {
  early: "#6cb6ff",
  good: "#5fd08a",
  close: "#f5d547",
  tooEarly: "#e8eaed",
  breakdown: "#ef5350",
};

/** x on the curve: 0 new part, 0.45 inspect-P, 1 F. */
export const P_X = 0.45;
export const ZONES: { from: number; to: number; outcome: Outcome; label: string }[] = [
  { from: 0, to: P_X, outcome: "tooEarly", label: "Too early" },
  { from: P_X, to: P_X + (1 - P_X) * VISIBLE_P, outcome: "early", label: "Early" },
  { from: P_X + (1 - P_X) * VISIBLE_P, to: P_X + (1 - P_X) * LOUD_P, outcome: "good", label: "Good" },
  { from: P_X + (1 - P_X) * LOUD_P, to: 1, outcome: "close", label: "Close" },
];

/** Condition (1 healthy, 0 failed) at curve position x. */
export function condition(x: number): number {
  if (x <= P_X) return 1;
  const t = Math.min(1, (x - P_X) / (1 - P_X));
  return 1 - t * t;
}

export function el(name: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text) e.textContent = text;
  return e;
}

export function drawCurve(svg: SVGSVGElement, fixes: FixRecord[]): void {
  const W = 320;
  const H = 150;
  const L = 14;
  const R = 300;
  const T = 18;
  const B = 112;
  const X = (x: number) => L + x * (R - L);
  const Y = (c: number) => B - c * (B - T);
  const kids: SVGElement[] = [];
  for (const z of ZONES) {
    kids.push(el("rect", { x: X(z.from), y: T - 6, width: X(z.to) - X(z.from), height: B - T + 6, fill: OUTCOME_COLOR[z.outcome], "fill-opacity": z.outcome === "tooEarly" ? 0.05 : 0.12 }));
    kids.push(el("text", { x: (X(z.from) + X(z.to)) / 2, y: B + 14, "text-anchor": "middle", "font-size": 10, fill: OUTCOME_COLOR[z.outcome], "font-family": "Sofia Sans, sans-serif" }, z.label));
  }
  kids.push(el("rect", { x: X(1), y: T - 6, width: R + 12 - X(1), height: B - T + 6, fill: OUTCOME_COLOR.breakdown, "fill-opacity": 0.14 }));
  kids.push(el("text", { x: X(1) + 7, y: B + 14, "text-anchor": "middle", "font-size": 10, fill: OUTCOME_COLOR.breakdown, "font-family": "Sofia Sans, sans-serif" }, "F"));
  let d = "";
  for (let k = 0; k <= 60; k++) {
    const x = k / 60;
    d += `${k ? "L" : "M"}${X(x).toFixed(1)},${Y(condition(x)).toFixed(1)}`;
  }
  kids.push(el("path", { d, fill: "none", stroke: "#9aa3ad", "stroke-width": 2 }));
  kids.push(el("text", { x: X(P_X), y: T - 8, "text-anchor": "middle", "font-size": 10, fill: "#9aa3ad", "font-family": "Sofia Sans Semi Condensed, sans-serif" }, "P"));
  kids.push(el("line", { x1: X(P_X), y1: T - 4, x2: X(P_X), y2: B, stroke: "#59616a", "stroke-dasharray": "3 3" }));
  kids.push(el("text", { x: L, y: 142, "font-size": 10, fill: "#9aa3ad", "font-family": "Sofia Sans, sans-serif" }, "New part"));
  kids.push(el("text", { x: R + 6, y: 142, "text-anchor": "end", "font-size": 10, fill: "#9aa3ad", "font-family": "Sofia Sans, sans-serif" }, "Wear  →"));

  // Dots: stack ones that land close together so every fix shows.
  const placed: { x: number; y: number }[] = [];
  for (const f of fixes) {
    const cx = f.outcome === "breakdown" ? X(1) + 7 : X(f.curveX);
    let cy = f.outcome === "breakdown" ? Y(0) - 4 : Y(condition(f.curveX));
    while (placed.some((p) => Math.abs(p.x - cx) < 7 && Math.abs(p.y - cy) < 7)) cy -= 7;
    placed.push({ x: cx, y: cy });
    kids.push(el("circle", { cx, cy, r: 4.2, fill: OUTCOME_COLOR[f.outcome], stroke: "#14171b", "stroke-width": 1.2 }));
  }
  svg.replaceChildren(...kids);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
}
