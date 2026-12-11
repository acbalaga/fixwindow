import { expect, test, type Page } from "@playwright/test";

type Rect = { x: number; y: number; w: number; h: number };
type Peek = { mode: string; remaining: number; value: number; visible: string[]; bays: Rect[]; tutorial: string | null };
const peek = (page: Page) => page.evaluate(() => (window as unknown as { __fixwindow: () => Peek }).__fixwindow());
const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

test("tutorial, a full shift at phone width, and a share line", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Fix Window" })).toBeVisible();
  await page.screenshot({ path: "test-results/menu.png" });

  // First Start opens the tutorial. Do its first step (tap the pump), then skip the rest.
  await page.getByRole("button", { name: "Start shift" }).click();
  await expect(page.locator("#coach")).toBeVisible();
  let p = await peek(page);
  expect(p.mode).toBe("tutorial");
  const first = p.tutorial;
  await page.touchscreen.tap(centre(p.bays[0]!).x, centre(p.bays[0]!).y);
  await page.waitForTimeout(2_500);
  await page.screenshot({ path: "test-results/tutorial.png" });
  p = await peek(page);
  expect(p.tutorial).not.toBe(first);
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Start shift" }).click();
  await expect(page.locator("#hud")).toBeVisible();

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
      await page.screenshot({ path: "test-results/play.png" });
    }
    await page.waitForTimeout(400);
  }
  await expect(page.locator("#result")).toBeVisible({ timeout: 5_000 });
  await page.screenshot({ path: "test-results/result.png", fullPage: true });
  await expect(page.locator("#share-preview")).toContainText("Fix Window #");
  await expect(page.locator("#result-rank")).not.toBeEmpty();
  expect(await page.locator("#pf circle").count()).toBeGreaterThan(0);

  // The day's first shift is the official one; the next run says it's practice.
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator("#paused-note")).toContainText("practice");
  expect(errors).toEqual([]);
});
