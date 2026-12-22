import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "smoke.spec.ts",
  timeout: 240_000, // the tutorial, a 90 s shift and screenshots, on a slow CI machine
  use: { baseURL: "http://localhost:4173" },
  webServer: { command: "npx vite preview --port 4173 --strictPort", port: 4173, reuseExistingServer: !process.env.CI },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "small-phone", use: { ...devices["iPhone SE"], defaultBrowserType: "chromium" } },
    // Touch stays on so the same test can tap; the layout only looks at the window's shape.
    { name: "desktop", use: { viewport: { width: 1440, height: 900 }, hasTouch: true } },
  ],
});
