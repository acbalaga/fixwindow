import { expect, test, type Page } from "@playwright/test";

type Rect = { x: number; y: number; w: number; h: number };
type Peek = { mode: string; remaining: number; value: number; visible: string[]; bays: Rect[]; tutorial: string | null };
const peek = (page: Page) => page.evaluate(() => (window as unknown as { __fixwindow: () => Peek }).__fixwindow());
const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Nothing on the open panel sticks out sideways, and every bay sits inside the screen. */
async function checkLayout(page: Page, panel: string | null) {
  const vw = page.viewportSize()!.width;
  const vh = page.viewportSize()!.height;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw);
  if (panel) {
    const wide = await page.evaluate((id) => {
      const out: string[] = [];
      for (const el of document.querySelectorAll(`#${id} *`)) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.left < -1 || r.right > window.innerWidth + 1)) out.push(`${el.tagName}#${el.id}.${el.className}`);
      }
      return out;
    }, panel);
    expect(wide).toEqual([]);
  } else {
    const p = await peek(page);
    for (const b of p.bays) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(vw);
      expect(b.y + b.h).toBeLessThanOrEqual(vh);
      // Bays sit in the bottom 60% (one-thumb rule), so on a small phone they are short but never under a tap target.
      expect(b.h).toBeGreaterThanOrEqual(44);
    }
    const hud = await page.locator("#hud").boundingBox();
    if (hud) expect(p.bays[0]!.y).toBeGreaterThanOrEqual(hud.y + hud.height - 1);
  }
}

test("a lesson: move the slider, answer the question, keep the progress", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Learn the P-F curve" }).click();
  await checkLayout(page, "lessons");
  await page.getByRole("button", { name: "What the P-F curve is" }).click();
  await checkLayout(page, "lesson");
  const slider = page.getByRole("slider");
  await slider.fill("100");
  await expect.poll(async () => (await peek(page)).visible[0]).toBe("broken");
  await slider.fill("10");
  await expect.poll(async () => (await peek(page)).visible[0]).toBe("healthy");
  await page.getByRole("button", { name: "Past F, it has failed" }).click();
  await expect(page.locator(".quiz .readout")).toContainText("Not quite");
  await page.getByRole("button", { name: "Between P and F" }).click();
  await expect(page.locator(".quiz .readout")).toContainText("Right");
  for (let i = 0; i < 5; i++) {
    await page.getByRole("button", { name: "Next lesson" }).click();
    await checkLayout(page, "lesson");
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(".num.ok")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start shift" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("without WebGL2 the plain plant still plays", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
      return a[0] === "webgl2" ? null : get.apply(this, a);
    } as typeof HTMLCanvasElement.prototype.getContext;
    localStorage.setItem("fixwindow:tutorial-done", "1");
  });
  await page.goto("/");
  await expect.poll(async () => ((await peek(page)) as Peek & { plant: string }).plant).toBe("flat");
  await page.getByRole("button", { name: "Start shift" }).click();
  const c = centre((await peek(page)).bays[1]!);
  await page.touchscreen.tap(c.x, c.y);
  await expect.poll(async () => (await peek(page)).visible[1]).toBe("repair");
});

test("tutorial, a full shift at phone width, and a share line", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Fix Window" })).toBeVisible();
  await page.screenshot({ path: `test-results/${test.info().project.name}-menu.png` });
  await checkLayout(page, "menu");

  // First Start opens the tutorial. Do its first step (tap the pump), then skip the rest.
  await page.getByRole("button", { name: "Start shift" }).click();
  await expect(page.locator("#coach")).toBeVisible();
  let p = await peek(page);
  expect(p.mode).toBe("tutorial");
  const first = p.tutorial;
  await page.touchscreen.tap(centre(p.bays[0]!).x, centre(p.bays[0]!).y);
  await page.waitForTimeout(2_500);
  await page.screenshot({ path: `test-results/${test.info().project.name}-tutorial.png` });
  p = await peek(page);
  expect(p.tutorial).not.toBe(first);
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Start shift" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await checkLayout(page, null);

  // Scan every machine once: each kind draws its own scan, and the shift must keep running.
  for (let i = 0; i < 5; i++) {
    const c = centre((await peek(page)).bays[i]!);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await page.waitForTimeout(900);
  }
  const before = (await peek(page)).remaining;
  await page.waitForTimeout(1_000);
  expect((await peek(page)).remaining).toBeLessThan(before);

  // Play like a careful player: fix whatever shows a sign, hold to scan now and then.
  const started = Date.now();
  let shot = false;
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
    if (!shot && p.remaining < 50) {
      shot = true;
      await page.screenshot({ path: `test-results/${test.info().project.name}-play.png` });
    }
    await page.waitForTimeout(400);
  }
  await expect(page.locator("#result")).toBeVisible({ timeout: 5_000 });
  await page.screenshot({ path: `test-results/${test.info().project.name}-result.png`, fullPage: true });
  await expect(page.locator("#share-preview")).toContainText("Fix Window #");
  await page.getByRole("button", { name: "How it works" }).click();
  await checkLayout(page, "result");
  await expect(page.locator("#result-rank")).not.toBeEmpty();
  expect(await page.locator("#pf circle").count()).toBeGreaterThan(0);

  // The day's first shift is the official one; the next run says it's practice.
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator("#paused-note")).toContainText("practice");
  expect(errors).toEqual([]);
});
