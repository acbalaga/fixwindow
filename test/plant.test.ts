import { describe, expect, it } from "vitest";
import { Geo, groundAt, project, type Camera } from "../src/gl";
import { MODELS } from "../src/models";
import { bayAt, cardRect, layout, trendRect } from "../src/render";
import { PLANT } from "../src/sim";

const SCREENS = [[320, 568], [360, 640], [390, 844], [430, 932], [1280, 800]] as const;

describe("plant layout", () => {
  it("gives every machine its own tap area of at least 44 px, on screen", () => {
    for (const [w, h] of SCREENS)
      for (const n of [1, 3, 5]) {
        const l = layout(w, h, n, Math.round(h * 0.4) + 56, 10);
        expect(l.bays.length).toBe(n);
        l.bays.forEach((a, i) => {
          expect(Math.min(a.w, a.h)).toBeGreaterThanOrEqual(44);
          expect(a.x).toBeGreaterThanOrEqual(0);
          expect(a.x + a.w).toBeLessThanOrEqual(w);
          expect(a.y + a.h).toBeLessThanOrEqual(h);
          expect(bayAt(l, a.x + a.w / 2, a.y + a.h / 2)).toBe(i);
          for (const b of l.bays.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
          const [c, t] = [cardRect(a), trendRect(a)];
          expect(c.y + c.h).toBeLessThanOrEqual(a.y + a.h + 0.01);
          expect(t.h).toBeGreaterThan(8);
        });
      }
  });
  it("puts neighbours in line across the walkway from each other", () => {
    const l = layout(390, 844, 5, 394, 10);
    for (let i = 1; i < 5; i++) {
      expect(l.bays[i]!.y).toBeGreaterThan(l.bays[i - 1]!.y);
      expect(l.bays[i]!.x).not.toBe(l.bays[i - 1]!.x);
    }
  });
});

describe("3D plant", () => {
  it("finds the ground under a screen point and projects it back", () => {
    const cam: Camera = { w: 390, h: 844, f: 2200, dist: 48, pitch: 0.62 };
    for (const [x, y] of [[195, 422], [40, 700], [350, 100]] as const) {
      const g = groundAt(cam, x, y);
      const p = project(cam, [g.x, 0, g.z]);
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
    }
  });
  it("builds every machine from whole triangles with finite numbers, standing on the floor", () => {
    for (const kind of PLANT) {
      const m = MODELS[kind]();
      const parts: Geo[] = [m.body, ...m.rotors.map((r) => r.geo), ...(m.guard ? [m.guard] : [])];
      expect(m.rotors.length, kind).toBeGreaterThan(0);
      for (const g of parts) {
        expect(g.v.length % 30).toBe(0);
        expect(g.v.every(Number.isFinite)).toBe(true);
      }
      const ys = m.body.v.filter((_, i) => i % 10 === 1);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.001);
    }
  });
  it("turns the meshed gears at matching tooth speed", () => {
    const [big, small] = MODELS.gearbox().rotors;
    expect(big!.speed * 20).toBeCloseTo(-small!.speed * 12, 6);
  });
});
