/**
 * The lessons: a list, then one lesson at a time under a live 3D machine. Sliders and buttons pose that
 * machine, so the curve and the thing it describes always move together. DOM is built with textContent only.
 */
import { CLUES, fixCost, HOME, LESSONS, PLANT_TIMES, SOURCES, WALKDOWN, WINDOW_WEEKS, worstWarning, type Lesson } from "./lessons";
import { drawCurve, el as svg, OUTCOME_COLOR, P_X } from "./plot";
import { Game, LOUD_P, OUTCOMES, VISIBLE_P, type FaultMode, type Kind, type Outcome } from "./sim";

type Child = Node | string;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}

export interface LearnHost {
  /** Put a machine on the stage. */
  stage(game: Game): void;
  done(): string[];
  markDone(id: string): void;
  close(): void;
}

/** Fault progress for a point on the curve, null while healthy. */
export function progressAt(x: number): number | null {
  return x < P_X ? null : (x - P_X) / (1 - P_X);
}
export function zoneAt(d: number | null): Outcome {
  return d === null ? "tooEarly" : d >= 1 ? "breakdown" : d >= LOUD_P ? "close" : d >= VISIBLE_P ? "good" : "early";
}

const SAYS: Record<Outcome, string> = {
  tooEarly: "Healthy. Nothing to find yet, and nothing to fix.",
  early: "Past P. The reading creeps up, but nobody walking by would notice.",
  good: "The warning is clear and there's still time to plan the job.",
  close: "Critical. It shakes and runs hot. Fix it now or lose it.",
  breakdown: "F. It has stopped, and it damaged more than the part that wore out.",
};

export class Learn {
  private game = new Game(1);
  private index = 0;

  constructor(
    private list: HTMLElement,
    private sheet: HTMLElement,
    private host: LearnHost,
  ) {}

  private pose(d: number | null, mode: FaultMode = "sensor"): void {
    this.game.pose(0, d, mode);
  }
  private put(kind: Kind): void {
    this.game = new Game(7, { kinds: [kind], scripted: true, falseAlarms: false, duration: Infinity });
    this.host.stage(this.game);
  }

  showList(): void {
    const done = this.host.done();
    const items = LESSONS.map((l, i) => {
      const ok = done.includes(l.id);
      const b = h("button", "lesson-row", h("span", ok ? "num ok" : "num", ok ? "✓" : String(i + 1)), h("span", "", h("b", "", l.title), h("small", "", ok ? "Done" : l.blurb)));
      b.type = "button";
      b.addEventListener("click", () => this.open(i));
      return h("li", "", b);
    });
    const back = h("button", "btn ghost", "Back to menu");
    back.type = "button";
    back.addEventListener("click", () => this.host.close());
    const title = h("h2", "", "Learn the P-F curve");
    title.tabIndex = -1;
    this.list.replaceChildren(
      h("div", "lessons-head", title, h("p", "tag", "Six short lessons on how machines fail and when to step in. No engineering background needed.")),
      h("ol", "lessons", ...items),
      h("div", "actions", back),
    );
    this.list.scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  open(i: number): void {
    this.index = i;
    const l = LESSONS[i]!;
    this.put(l.kind);
    const title = h("h2", "", l.title);
    title.tabIndex = -1;
    const all = h("button", "link-btn", "All lessons");
    all.type = "button";
    all.addEventListener("click", () => this.host.close());
    this.sheet.replaceChildren(
      h("div", "sheet-top", h("span", "played", `Lesson ${i + 1} of ${LESSONS.length}`), all),
      title,
      ...l.body.map((t) => h("p", "body", t)),
      this.figure(l),
      h("p", "takeaway", l.takeaway),
      this.quiz(l),
    );
    this.sheet.scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  private figure(l: Lesson): HTMLElement {
    switch (l.figure) {
      case "curve":
        return this.curve();
      case "signs":
        return this.signs();
      case "interval":
        return this.interval();
      case "cost":
        return this.cost();
      case "walkdown":
        return this.walkdown();
      case "world":
        return this.world();
    }
  }

  private slider(label: string, min: number, max: number, value: number, on: (v: number) => string): HTMLElement {
    const input = h("input", "slider");
    Object.assign(input, { type: "range", min: String(min), max: String(max), step: "1", value: String(value) });
    const out = h("p", "readout");
    out.setAttribute("aria-live", "polite");
    const run = () => {
      const text = on(Number(input.value));
      input.setAttribute("aria-valuetext", text);
      if (out.textContent !== text) out.textContent = text;
    };
    input.addEventListener("input", run);
    run();
    return h("div", "", h("label", "slide", h("span", "", label), input), out);
  }

  /** A row of choices where one is on. */
  private choices<T extends string>(label: string, items: { id: T; text: string }[], first: T, on: (id: T) => void): HTMLElement {
    const row = h("div", "chips");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    const pick = (id: T) => {
      for (const b of row.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.id === id));
      on(id);
    };
    for (const it of items) {
      const b = h("button", "chip", it.text);
      b.type = "button";
      b.dataset.id = it.id;
      b.addEventListener("click", () => pick(it.id));
      row.append(b);
    }
    pick(first);
    return row;
  }

  private art(w: number, ht: number, label: string): SVGSVGElement {
    const s = svg("svg", { viewBox: `0 0 ${w} ${ht}`, role: "img", "aria-label": label }) as SVGSVGElement;
    return s;
  }

  private curve(): HTMLElement {
    const s = this.art(320, 150, "P-F curve: condition stays level, starts to drop at P and reaches zero at F");
    return h("div", "fig", s, this.slider("Drag through the pump's life", 0, 100, 20, (v) => {
      const x = v / 100;
      const d = progressAt(x);
      const zone = zoneAt(d);
      this.pose(d);
      drawCurve(s, [{ t: 0, bay: 0, kind: "pump", outcome: zone, curveX: x, lifeUsed: 0 }]);
      return SAYS[zone];
    }));
  }

  private signs(): HTMLElement {
    const rows = CLUES.map((c) => h("li", "", h("b", "", c.name), h("span", "", c.how)));
    return h("div", "fig", h("ol", "clues", ...rows), this.slider("Drag from P to F", 0, 100, 5, (v) => {
      const d = v / 100;
      this.pose(d);
      CLUES.forEach((c, i) => rows[i]!.classList.toggle("on", d >= c.from));
      if (d >= 1) return "F. The gears have seized.";
      const left = Math.round((1 - d) * 100);
      const n = CLUES.filter((c) => d >= c.from).length;
      return `${n} of ${CLUES.length} clues showing. ${left}% of the window left.`;
    }));
  }

  private interval(): HTMLElement {
    const s = this.art(320, 92, "Timeline of checks against an 8 week window");
    const X = (w: number) => 14 + (w / 14) * 292;
    const text = (x: number, y: number, t: string, fill: string, anchor = "middle") => svg("text", { x, y, fill, "font-size": 11, "text-anchor": anchor, "font-family": "Sofia Sans, sans-serif" }, t);
    return h("div", "fig", s, this.slider("Weeks between checks", 1, 12, 4, (n) => {
      const left = worstWarning(n);
      // The first check is just before the fault starts, one week in.
      const P = 1;
      const F = P + WINDOW_WEEKS;
      const kids = [
        svg("rect", { x: X(P), y: 26, width: X(F) - X(P), height: 30, fill: OUTCOME_COLOR.good, "fill-opacity": 0.16 }),
        svg("rect", { x: X(P), y: 26, width: X(Math.min(F, P + n)) - X(P), height: 30, fill: "#9aa3ad", "fill-opacity": 0.28 }),
        svg("line", { x1: X(0), y1: 56, x2: X(14), y2: 56, stroke: "#59616a", "stroke-width": 1.5 }),
        svg("line", { x1: X(P), y1: 18, x2: X(P), y2: 56, stroke: OUTCOME_COLOR.good, "stroke-width": 2 }),
        svg("line", { x1: X(F), y1: 18, x2: X(F), y2: 56, stroke: OUTCOME_COLOR.breakdown, "stroke-width": 2 }),
        text(X(P), 13, "P", OUTCOME_COLOR.good),
        text(X(F), 13, "F", OUTCOME_COLOR.breakdown),
        text(X(0), 88, "Dots are checks", "#9aa3ad", "start"),
      ];
      for (let w = P - 0.12; w <= 14; w += n) {
        const caught = w > P && w < F;
        kids.push(svg("circle", { cx: X(w), cy: 56, r: 5, fill: caught ? OUTCOME_COLOR.good : "#9aa3ad", stroke: "#1e2227", "stroke-width": 1.5 }));
      }
      if (left > 0) kids.push(text((X(P + n) + X(F)) / 2, 45, left > 1 ? `${left} weeks` : "1 week", OUTCOME_COLOR.good));
      s.replaceChildren(...kids);
      this.pose(Math.min(1, n / WINDOW_WEEKS));
      const every = n === 1 ? "Every week" : `Every ${n} weeks`;
      if (left === 0) return `${every}: on the worst day it fails before you look again.`;
      return `${every}: on the worst day you still get ${left} ${left === 1 ? "week" : "weeks"} of warning.`;
    }));
  }

  private cost(): HTMLElement {
    const order: Outcome[] = ["tooEarly", "early", "good", "close", "breakdown"];
    const at: Record<Outcome, number | null> = { tooEarly: null, early: 0.25, good: 0.55, close: 0.9, breakdown: 1 };
    const s = this.art(320, 140, `Cost of a fix: ${order.map((o) => `${OUTCOMES[o].label} ${fixCost(o)}`).join(", ")}`);
    const out = h("p", "readout");
    out.setAttribute("aria-live", "polite");
    const top = fixCost("breakdown");
    const chips = this.choices("When to fix", order.map((o) => ({ id: o, text: OUTCOMES[o].label })), "good", (pick) => {
      this.pose(at[pick]);
      s.replaceChildren(...order.flatMap((o, i) => {
        const y = 6 + i * 27;
        const on = o === pick;
        const w = (fixCost(o) / top) * 178;
        return [
          svg("text", { x: 0, y: y + 14, fill: on ? "#e4e7ea" : "#9aa3ad", "font-size": 12, "font-weight": on ? 700 : 400, "font-family": "Sofia Sans, sans-serif" }, OUTCOMES[o].label),
          svg("rect", { x: 84, y, width: w, height: 19, rx: 4, fill: OUTCOME_COLOR[o], "fill-opacity": on ? 1 : 0.35 }),
          svg("text", { x: 90 + w, y: y + 14, fill: on ? "#e4e7ea" : "#9aa3ad", "font-size": 12, "font-weight": 700, "font-family": "Sofia Sans Semi Condensed, sans-serif" }, String(fixCost(o))),
        ];
      }));
      const { parts, down } = OUTCOMES[pick];
      out.textContent = `${OUTCOMES[pick].label}: ${parts} in parts and ${down} s stopped.`;
    });
    return h("div", "fig", s, chips, out);
  }

  private walkdown(): HTMLElement {
    const out = h("p", "readout");
    out.setAttribute("aria-live", "polite");
    const kinds = Object.keys(WALKDOWN) as Kind[];
    const chips = this.choices("Machine", kinds.map((k) => ({ id: k, text: k[0]!.toUpperCase() + k.slice(1) })), "pump", (k) => {
      this.put(k);
      // Just before the warning: the sign shows on the machine while its reading is still flat.
      this.pose(VISIBLE_P - 0.01, "physical");
      out.textContent = WALKDOWN[k];
    });
    return h("div", "fig", chips, out);
  }

  private world(): HTMLElement {
    const head = (...t: string[]) => h("thead", "", h("tr", "", ...t.map((x) => Object.assign(h("th", "", x), { scope: "col" }))));
    const row = (...t: string[]) => h("tr", "", ...t.map((x) => h("td", "", x)));
    this.pose(null);
    return h("div", "fig",
      h("h3", "", "At home"),
      h("table", "", head("Thing", "P, the sign", "F, the failure"), h("tbody", "", ...HOME.map((r) => row(r.thing, r.p, r.f)))),
      h("h3", "", "In a plant"),
      h("table", "", head("Machine", "First sign", "Rough window"), h("tbody", "", ...PLANT_TIMES.map((r) => row(r.thing, r.p, r.time)))),
      h("p", "small", "These are rough ranges to show the idea. Real windows depend on the machine, its load and the fault, so don't plan maintenance from this table."),
      h("h3", "", "Where this comes from"),
      h("ul", "small", ...SOURCES.map((t) => h("li", "", t))),
    );
  }

  private quiz(l: Lesson): HTMLElement {
    const why = h("p", "readout");
    why.setAttribute("aria-live", "polite");
    const last = this.index === LESSONS.length - 1;
    const next = h("button", "btn", last ? "Finish" : "Next lesson");
    next.type = "button";
    next.addEventListener("click", () => (last ? this.host.close() : this.open(this.index + 1)));
    const buttons = l.quiz.options.map((o) => {
      const b = h("button", "option", o.text);
      b.type = "button";
      b.addEventListener("click", () => {
        for (const x of buttons) x.classList.remove("right", "wrong");
        b.classList.add(o.right ? "right" : "wrong");
        why.textContent = o.right ? o.why : `Not quite. ${o.why}`;
        if (o.right) this.host.markDone(l.id);
      });
      return b;
    });
    return h("section", "quiz", h("h3", "", "Quick check"), h("p", "body", l.quiz.q), ...buttons, why, h("div", "actions", next));
  }
}
