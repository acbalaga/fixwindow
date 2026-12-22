import "./style.css";
import { Sfx } from "./audio";
import { dayNumber, manilaDate, parseDaily, type DailyRecord } from "./daily";
import { Learn } from "./learn";
import { parseDone } from "./lessons";
import { drawCurve, OUTCOME_COLOR } from "./plot";
import { quipFor, rankFor } from "./rank";
import { bayAt, COLORS, layout, Renderer, spoken, type Fx, type Layout } from "./render";
import { hashSeed } from "./rng";
import type { Scene } from "./scene";
import { SQUARE, shareText } from "./share";
import { Game, OUTCOMES, STEP, type GameEvent, type JobType, type RunSummary, type Visible } from "./sim";
import { Tutorial } from "./tutorial";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Mode = "menu" | "tutorial" | "ready" | "playing" | "paused" | "result" | "lessons" | "lesson";

const HOLD_SECONDS = 0.5;
const today = manilaDate(new Date());
const day = dayNumber(today);
const dailySeed = hashSeed(`fixwindow:${today}`);
const KEY = {
  day: `fixwindow:${today}`,
  tutorial: "fixwindow:tutorial-done",
  muted: "fixwindow:muted",
  lessons: "fixwindow:lessons",
};

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode: nothing is remembered, the game still plays */
    }
  },
};
const loadDaily = (): DailyRecord | null => parseDaily(store.get(KEY.day));
const saveDaily = (rec: DailyRecord) => store.set(KEY.day, JSON.stringify(rec));

// ---- setup ----
const canvas = $<HTMLCanvasElement>("plant");
const renderer = new Renderer(canvas);
/** The 3D plant loads after the page is up. `flat` is the stand-in when WebGL2 is missing or lost. */
let scene: Scene | null = null;
let flat = false;
const sfx = new Sfx();
sfx.muted = store.get(KEY.muted) === "1";
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

let mode: Mode = "menu";
let game = new Game(hashSeed(`demo:${today}`));
let tutorial: Tutorial | null = null;
let official = false;
let lastRun: RunSummary | null = null;
let lay: Layout = layout(360, 640, 5, 80, 16);
const fx: Fx = { hold: null, jolt: [], popups: [], reducedMotion: calm.matches, point: null, locked: [], banner: null };
let shownVisible: Visible[] = [];
let lastBeep = 0;
let bannersShown = 0;

/** A landscape desktop window. The CSS desktop block uses the same query; everything else gets the one-thumb layout. */
const desktop = window.matchMedia("(min-width: 900px) and (min-height: 500px) and (orientation: landscape)");
/** Width of the text panel beside the plant on a desktop window. */
function sideWidth(): number {
  return Math.round(Math.min(600, Math.max(420, window.innerWidth * 0.4)));
}
// One-thumb rule: every control sits in the bottom 60% of a portrait screen.
function zoneTop(): number {
  return Math.round(window.innerHeight * 0.4);
}
/** Menus over the plant show it in the top part of the screen; play keeps it under the thumb. */
function planLayout(): Layout {
  const [w, h] = [window.innerWidth, window.innerHeight];
  if (desktop.matches) {
    const beside = { left: sideWidth() };
    if (mode === "menu" || mode === "ready") return layout(w, h, game.bays, Math.round(h * 0.12), Math.round(h * 0.06), false, beside);
    if (mode === "lesson") return layout(w, h, 1, Math.round(h * 0.16), Math.round(h * 0.12), true, beside);
    // Clear of the score bar, or of the taller tutorial note.
    return layout(w, h, game.bays, mode === "tutorial" ? 112 : 80, 16, true, { left: 0 });
  }
  if (mode === "menu" || mode === "ready") return layout(w, h, game.bays, 4, h - zoneTop() - 10, false);
  if (mode === "lesson") return layout(w, h, 1, 8, h - zoneTop() + 8);
  return layout(w, h, game.bays, zoneTop() + 56, 10);
}
/** Set when the plant must be redrawn even behind a closed panel. */
let stale = true;
function relayout(): void {
  document.documentElement.style.setProperty("--zone", `${zoneTop()}px`);
  document.documentElement.style.setProperty("--side", `${sideWidth()}px`);
  const dpr = window.devicePixelRatio || 1;
  renderer.resize(window.innerWidth, window.innerHeight, dpr);
  lay = planLayout();
  scene?.place(lay, game.machines.map((m) => m.spec.kind), window.innerWidth, window.innerHeight, dpr);
  stale = true;
}
async function loadScene(): Promise<void> {
  const el = $<HTMLCanvasElement>("scene");
  try {
    const { Scene } = await import("./scene");
    scene = await Scene.create(el);
    flat = scene === null;
    el.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      scene = null;
      flat = true;
    });
    el.addEventListener("webglcontextrestored", async () => {
      scene = await Scene.create(el);
      flat = scene === null;
      relayout();
    });
  } catch {
    flat = true;
  }
  relayout();
}
window.addEventListener("resize", relayout);
calm.addEventListener?.("change", () => (fx.reducedMotion = calm.matches));

function setMute(m: boolean): void {
  sfx.muted = m;
  store.set(KEY.muted, m ? "1" : "0");
  $("mute").classList.toggle("muted", m);
  $("mute").setAttribute("aria-pressed", String(m));
  $("mute").setAttribute("aria-label", m ? "Turn sound on" : "Mute sound");
  sfx.plant(mode === "playing" || mode === "tutorial");
}
setMute(sfx.muted);
$("mute").addEventListener("click", () => setMute(!sfx.muted));

type Panel = "menu" | "paused" | "ready" | "result" | "lessons" | "lesson";
function show(panel: Panel | null): void {
  for (const id of ["menu", "paused", "ready", "result", "lessons", "lesson"]) $(id).hidden = id !== panel;
}

// ---- menu ----
$("menu-day").textContent = `#${day}`;
function refreshMenu(): void {
  const rec = loadDaily();
  const el = $("menu-played");
  el.hidden = !rec;
  if (rec) {
    el.textContent = rec.final
      ? `Today's shift: ${rec.run.value.toLocaleString("en-US")}, ${rankFor(rec.run.value)}. More runs are practice.`
      : `Today's shift ended early at ${rec.run.value.toLocaleString("en-US")}. More runs are practice.`;
  }
}
refreshMenu();

function beginShift(): void {
  sfx.unlock();
  official = loadDaily() === null;
  game = new Game(dailySeed);
  renderer.reset();
  scene?.reset();
  tutorial = null;
  if (official) saveDaily({ run: game.summary(), final: false });
  mode = "playing";
  bannersShown = 0;
  fx.popups = [];
  fx.point = null;
  fx.locked = [];
  shownVisible = [];
  show(null);
  $("coach").hidden = true;
  $("hud").hidden = false;
  relayout();
  updateHud();
  sfx.plant(true);
}

function beginTutorial(): void {
  sfx.unlock();
  tutorial = new Tutorial();
  game = tutorial.game;
  renderer.reset();
  scene?.reset();
  mode = "tutorial";
  fx.popups = [];
  shownVisible = [];
  show(null);
  $("hud").hidden = true;
  $("coach").hidden = false;
  $("coach-text").textContent = tutorial.text;
  relayout();
  sfx.plant(true);
}

function endTutorial(): void {
  store.set(KEY.tutorial, "1");
  tutorial = null;
  sfx.plant(false);
  $("coach").hidden = true;
  mode = "ready";
  $("ready-note").textContent = loadDaily()
    ? "Today's score is in, so this shift is practice. The machines wear faster every 30 seconds."
    : "This shift is today's score. The machines wear faster every 30 seconds.";
  game = new Game(hashSeed(`demo:${today}`));
  relayout();
  show("ready");
}

$("start").addEventListener("click", () => (store.get(KEY.tutorial) ? beginShift() : beginTutorial()));
$("learn").addEventListener("click", beginTutorial);
$("coach-skip").addEventListener("click", endTutorial);
$("ready-start").addEventListener("click", beginShift);
$("again").addEventListener("click", beginShift);

// ---- lessons ----
const learn = new Learn($("lessons"), $("lesson"), {
  stage(g) {
    game = g;
    mode = "lesson";
    renderer.reset();
    scene?.reset();
    show("lesson");
    relayout();
  },
  done: () => parseDone(store.get(KEY.lessons)),
  markDone(id) {
    store.set(KEY.lessons, JSON.stringify([...parseDone(store.get(KEY.lessons)), id]));
  },
  close: leaveLessons,
});
function openLessons(): void {
  mode = "lessons";
  show("lessons");
  learn.showList();
}
/** One step back: from a lesson to the list, from the list to the menu. */
function leaveLessons(): void {
  if (mode === "lesson") return openLessons();
  mode = "menu";
  game = new Game(hashSeed(`demo:${today}`));
  refreshMenu();
  relayout();
  show("menu");
  $("lessons-open").focus({ preventScroll: true });
}
$("lessons-open").addEventListener("click", openLessons);
$("result-learn").addEventListener("click", openLessons);

// ---- pause ----
function pause(): void {
  if (mode !== "playing") return;
  mode = "paused";
  fx.hold = null;
  sfx.plant(false);
  $("paused-note").textContent = official ? "Ending now counts as today's shift." : "This is a practice run.";
  show("paused");
  if (official) saveDaily({ run: game.summary(), final: false });
}
function resume(): void {
  if (mode !== "paused") return;
  mode = "playing";
  show(null);
  sfx.plant(true);
  last = performance.now();
}
$("pause").addEventListener("click", pause);
$("resume").addEventListener("click", resume);
$("quit").addEventListener("click", () => {
  mode = "playing";
  finish();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  if (document.hidden && mode === "tutorial") sfx.plant(false);
  if (!document.hidden && mode === "tutorial") sfx.plant(true);
});

// ---- input: tap a bay to fix, hold it to inspect ----
let press: { id: number; bay: number; x: number; y: number; at: number; fired: boolean } | null = null;

function command(bay: number, type: JobType): void {
  if (mode === "tutorial") {
    if (!tutorial?.allows(bay, type)) return;
  } else if (mode !== "playing") return;
  sfx.unlock();
  const events = type === "fix" ? game.tap(bay) : game.inspect(bay);
  if (type === "fix") sfx.tick();
  else sfx.scan();
  for (const ev of events) handle(ev, performance.now() / 1000);
}

canvas.addEventListener("pointerdown", (e) => {
  if (mode !== "playing" && mode !== "tutorial") return;
  const bay = bayAt(lay, e.clientX, e.clientY);
  if (bay === null) return;
  e.preventDefault();
  canvas.setPointerCapture?.(e.pointerId);
  press = { id: e.pointerId, bay, x: e.clientX, y: e.clientY, at: performance.now() / 1000, fired: false };
});
canvas.addEventListener("pointermove", (e) => {
  if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 28) press = null;
});
canvas.addEventListener("pointerup", (e) => {
  if (!press || e.pointerId !== press.id) return;
  if (!press.fired) command(press.bay, "fix");
  press = null;
  fx.hold = null;
});
canvas.addEventListener("pointercancel", () => {
  press = null;
  fx.hold = null;
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

function checkHold(now: number): void {
  if (!press || press.fired) {
    fx.hold = null;
    return;
  }
  const p = (now - press.at) / HOLD_SECONDS;
  // Show the ring only once it is clearly a hold, so a quick tap doesn't flash it.
  fx.hold = p > 0.2 ? { bay: press.bay, p: Math.min(1, p) } : null;
  if (p >= 1) {
    press.fired = true;
    fx.hold = null;
    command(press.bay, "inspect");
  }
}

window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const m = /^Digit([1-5])$/.exec(e.code);
  if (m && (mode === "playing" || mode === "tutorial")) {
    const bay = Number(m[1]) - 1;
    if (bay < game.bays) {
      e.preventDefault();
      command(bay, e.shiftKey ? "inspect" : "fix");
    }
  } else if ((e.code === "KeyP" || e.code === "Escape") && mode === "playing") pause();
  else if ((e.code === "KeyP" || e.code === "Escape") && mode === "paused") resume();
  else if (e.code === "Escape" && (mode === "lessons" || mode === "lesson")) leaveLessons();
});

// ---- events: sound, popups, screen reader ----
function popup(bay: number, text: string, color: string): void {
  // One label per bay: a new one replaces the old, so they never pile up.
  fx.popups = fx.popups.filter((p) => p.bay !== bay);
  fx.popups.push({ bay, text, color, born: performance.now() / 1000 });
}
function say(text: string): void {
  $("live").textContent = text;
}

function handle(ev: GameEvent, now: number): void {
  switch (ev.type) {
    case "fix": {
      const label = OUTCOMES[ev.outcome].label;
      // After a breakdown the repair panel already says so.
      if (ev.outcome !== "breakdown") popup(ev.bay, label, OUTCOME_COLOR[ev.outcome]);
      sfx.outcome(ev.outcome);
      if (ev.outcome === "good" || ev.outcome === "early") navigator.vibrate?.(12);
      say(`${game.machines[ev.bay]!.spec.label}: ${label}`);
      break;
    }
    case "inspect": {
      const word = ev.finding === "fault" ? "Fault found" : ev.finding === "glitch" ? "Sensor glitch" : "Healthy";
      // The verdict shows on the scan panel itself.
      say(`${game.machines[ev.bay]!.spec.label} scan: ${word}`);
      break;
    }
    case "breakdown":
      fx.jolt[ev.bay] = now;
      popup(ev.bay, "Breakdown", COLORS.red);
      sfx.breakdown();
      navigator.vibrate?.(60);
      say(`${game.machines[ev.bay]!.spec.label} broke down`);
      break;
    case "shock":
      fx.jolt[ev.bay] = now;
      break;
    case "queued":
      popup(ev.bay, ev.job === "fix" ? "Next" : "Scan next", COLORS.amber);
      break;
    case "cancelled":
      popup(ev.bay, "Cancelled", COLORS.muted);
      break;
    case "trip":
      sfx.trip();
      fx.banner = { text: "Plant trip: three machines down", born: now };
      break;
    case "end":
      if (mode === "playing") finish();
      break;
    default:
      break;
  }
}

/** Sounds for signs, by watching what the player can see change. */
function watchSigns(now: number): void {
  let anyLoud = false;
  for (let i = 0; i < game.bays; i++) {
    const v = game.visible(i);
    const before = shownVisible[i];
    if (v !== before) {
      if (v === "clear" && before === "healthy") {
        sfx.warn();
        say(spoken(game, i));
      }
      if (v === "loud") {
        sfx.loud();
        say(spoken(game, i));
      }
    }
    if (v === "loud") anyLoud = true;
    shownVisible[i] = v;
  }
  if (anyLoud && now - lastBeep > 0.9) {
    lastBeep = now;
    sfx.alarmBeep();
  }
}

// ---- HUD ----
function updateHud(): void {
  $("clock").textContent = String(Math.ceil(game.remaining));
  $("clock").parentElement!.classList.toggle("low", game.remaining <= 10);
  $("value").textContent = game.value.toLocaleString("en-US");
  const up = game.t > 0 ? Math.round((100 * game.upSeconds) / (game.bays * game.t)) : 100;
  $("uptime").textContent = `${up}%`;
}

function phaseBanners(now: number): void {
  if (bannersShown === 0 && game.t >= 30) {
    bannersShown = 1;
    fx.banner = { text: "Rush: machines wear faster", born: now };
  } else if (bannersShown === 1 && game.t >= 60) {
    bannersShown = 2;
    fx.banner = { text: "Ageing plant: windows get shorter", born: now };
  }
}

// ---- result ----
function finish(): void {
  if (mode !== "playing") return;
  mode = "result";
  press = null;
  fx.hold = null;
  sfx.plant(false);
  sfx.end();
  const run = game.summary();
  lastRun = run;
  if (official) saveDaily({ run, final: true });
  const rec = loadDaily();
  const shared = rec?.run ?? run;
  $("hud").hidden = true;
  show("result");
  $("result-title").textContent = official ? `Shift #${day}` : "Practice shift";
  $("result-value").textContent = run.value.toLocaleString("en-US");
  $("result-rank").textContent = run.tripped ? `${rankFor(run.value)} · plant tripped at ${Math.round(run.seconds)} s` : rankFor(run.value);
  $("result-quip").textContent = quipFor(run.value, run.tripped);
  $("r-uptime").textContent = `${run.uptime}%`;
  $("r-breakdowns").textContent = String(run.breakdowns);
  $("r-life").textContent = run.fixes.length ? `${run.lifeUsed}%` : "–";
  drawCurve($("pf") as unknown as SVGSVGElement, run.fixes);
  $("result-squares").textContent = run.outcomes.map((o) => SQUARE[o]).join("");
  $("result-note").textContent = official
    ? "Same shift for everyone today. A new one starts at midnight, Manila time."
    : `Your score for today stays ${shared.value.toLocaleString("en-US")}.`;
  $("share-preview").textContent = shareText(day, shared);
  $("share").textContent = "Share";
  relayout();
}

$("how").addEventListener("click", () => {
  const open = $("how-text").hidden;
  $("how-text").hidden = !open;
  $("how").setAttribute("aria-expanded", String(open));
});

$("share").addEventListener("click", async () => {
  const run = loadDaily()?.run ?? lastRun;
  if (!run) return;
  const text = shareText(day, run, `${location.origin}/`);
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (err) {
      if ((err as DOMException).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    $("share").textContent = "Copied";
  } catch {
    $("share").textContent = "Copy the text below";
  }
});

// ---- loop ----
let odd = false;
let acc = 0;
let last = performance.now();
function frame(nowMs: number): void {
  // Booked first, so a drawing error can never freeze a shift.
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  const dt = Math.min(0.25, (nowMs - last) / 1000);
  last = nowMs;
  const demo = mode === "menu" || mode === "ready";
  const live = demo || mode === "playing" || mode === "tutorial" || mode === "lesson";
  if (live && !document.hidden) {
    checkHold(now);
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const events = game.step();
      if (mode === "playing") for (const ev of events) handle(ev, now);
      else if (mode === "tutorial" && tutorial) {
        for (const ev of events) handle(ev, now);
        if (tutorial.update(events)) {
          if (tutorial.done) {
            endTutorial();
            break;
          }
          $("coach-text").textContent = tutorial.text;
        }
      } else if (demo) {
        // The menu's plant looks after itself.
        const due = game.machines.findIndex((_, i) => game.visible(i) === "loud" || game.visible(i) === "broken");
        if (due >= 0 && !game.job) game.tap(due);
        if (game.ended) game = new Game(hashSeed(`demo:${today}:${Math.floor(now)}`));
      }
      if (mode === "result") break;
    }
    if (mode === "playing" || mode === "tutorial") watchSigns(now);
    if (mode === "playing") {
      updateHud();
      phaseBanners(now);
    }
  } else acc = 0;
  if (tutorial && mode === "tutorial") {
    fx.point = tutorial.point;
    fx.locked = game.machines.map((_, i) => tutorial!.locked(i));
  } else {
    fx.point = null;
    fx.locked = [];
  }
  // Menus run at half rate (a still on devices that struggle), and a plant hidden behind a panel is not redrawn.
  odd = !odd;
  if (stale || (live && !(demo && (odd || scene?.struggling)))) {
    stale = false;
    scene?.draw(game, now, fx);
    if (scene?.tooSlow) {
      scene = null;
      flat = true;
    }
    renderer.draw(game, lay, now, fx, flat);
  }
}

document.fonts?.ready.then(relayout);
relayout();
requestAnimationFrame(frame);
// Let the menu paint first, then build the plant.
requestAnimationFrame(() => setTimeout(loadScene, 0));

// Read-only test hook for the browser smoke test.
(window as unknown as { __fixwindow: () => unknown }).__fixwindow = () => ({
  mode,
  remaining: game.remaining,
  value: game.value,
  visible: game.machines.map((_, i) => game.visible(i)),
  bays: lay.bays,
  plant: scene ? "3d" : flat ? "flat" : "loading",
  tutorial: tutorial ? tutorial.text : null,
});
