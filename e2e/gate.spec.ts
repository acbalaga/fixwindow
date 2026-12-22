// Release gate (GATE.md): one full play loop per phone size and browser engine, checking console
// output, sideways scroll, tap target sizes and where the controls sit on the screen.
import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

type Rect = { x: number; y: number; w: number; h: number };
type Peek = { mode: string; remaining: number; visible: string[]; bays: Rect[] };
const peek = (page: Page) => page.evaluate(() => (window as unknown as { __fixwindow: () => Peek }).__fixwindow());
const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

type Target = { name: string; w: number; h: number; top: number; bottom: number };

/** Every visible control on screen: its size and how far down the screen it sits (0 top, 1 bottom). */
async function targets(page: Page): Promise<Target[]> {
  return page.evaluate(() => {
    const out: { name: string; w: number; h: number; top: number; bottom: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], [role=button], input, select")) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || style.visibility === "hidden" || el.closest("[hidden]")) continue;
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.id).trim().replace(/\s+/g, " ");
      out.push({ name, w: Math.round(r.width), h: Math.round(r.height), top: r.top / innerHeight, bottom: r.bottom / innerHeight });
    }
    return out;
  });
}

async function noSidewaysScroll(page: Page) {
  const [sw, vw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(sw, "page scrolls sideways").toBeLessThanOrEqual(vw);
}

test("gate: full play loop", async ({ page }, info) => {
  const messages: string[] = [];
  page.on("pageerror", (e) => messages.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    // Chromium logs this about the test's own screenshots reading the WebGL canvas, not about the game.
    if (m.text().includes("GPU stall due to ReadPixels")) return;
    if (m.type() === "error" || m.type() === "warning") messages.push(`${m.type()}: ${m.text()}`);
  });
  const name = info.project.name;
  const shot = (step: string) => page.screenshot({ path: `test-results/gate/${name}-${step}.png` });
  const seen: Record<string, Target[]> = {};

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Fix Window" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await noSidewaysScroll(page);
  seen.menu = await targets(page);
  await shot("1-menu");

  await page.getByRole("button", { name: "Learn the P-F curve" }).click();
  await noSidewaysScroll(page);
  seen.lessons = await targets(page);
  await page.getByRole("button", { name: "What the P-F curve is" }).click();
  await noSidewaysScroll(page);
  seen.lesson = await targets(page);
  await shot("1b-lesson");
  await page.getByRole("button", { name: "All lessons" }).click();
  await page.getByRole("button", { name: "Back to menu" }).click();

  await page.getByRole("button", { name: "Start shift" }).click();
  await expect(page.locator("#coach")).toBeVisible();
  await noSidewaysScroll(page);
  seen.tutorial = await targets(page);
  await shot("2-tutorial");
  await page.getByRole("button", { name: "Skip" }).click();
  seen.ready = await targets(page);
  await shot("3-ready");
  await page.getByRole("button", { name: "Start shift" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await noSidewaysScroll(page);

  let p = await peek(page);
  const vh = page.viewportSize()!.height;
  seen.play = [
    ...(await targets(page)),
    ...p.bays.map((b, i) => ({ name: `machine ${i + 1}`, w: Math.round(b.w), h: Math.round(b.h), top: b.y / vh, bottom: (b.y + b.h) / vh })),
  ];

  const started = Date.now();
  let midShot = false;
  while (!(await page.locator("#result").isVisible()) && Date.now() - started < 180_000) {
    p = await peek(page);
    if (p.mode !== "playing") break;
    const target = p.visible.findIndex((v) => v === "loud" || v === "broken" || v === "clear" || v === "faint");
    if (target >= 0) {
      const c = centre(p.bays[target]!);
      await page.touchscreen.tap(c.x, c.y);
    } else if (Math.random() < 0.15) {
      const c = centre(p.bays[Math.floor(Math.random() * p.bays.length)]!);
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.waitForTimeout(650);
      await page.mouse.up();
    }
    if (!midShot && p.remaining < 50) {
      midShot = true;
      await shot("4-play");
    }
    await page.waitForTimeout(400);
  }
  await expect(page.locator("#result")).toBeVisible({ timeout: 5_000 });
  await noSidewaysScroll(page);
  seen.result = await targets(page);
  await shot("5-result");
  await page.getByRole("button", { name: "How it works" }).click();
  await noSidewaysScroll(page);
  await page.screenshot({ path: `test-results/gate/${name}-6-result-full.png`, fullPage: true });

  // Close the loop: a second shift starts cleanly.
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await page.waitForTimeout(1_500);
  expect((await peek(page)).mode).toBe("playing");

  const small = Object.entries(seen).flatMap(([screen, ts]) =>
    ts.filter((t) => t.w < 44 || t.h < 44).map((t) => `${screen}: "${t.name}" ${t.w}x${t.h}`),
  );
  const high = Object.entries(seen).flatMap(([screen, ts]) =>
    ts.filter((t) => t.top < 0.4).map((t) => `${screen}: "${t.name}" top at ${Math.round(t.top * 100)}%`),
  );
  writeFileSync(
    `test-results/gate/${name}.json`,
    JSON.stringify({ project: name, viewport: page.viewportSize(), messages, small, aboveBottom60: high, targets: seen }, null, 2),
  );
  expect(messages, "console errors or warnings").toEqual([]);
  expect(small, "tap targets under 44 x 44").toEqual([]);
});
