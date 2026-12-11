import { defineConfig } from "@playwright/test";

// Release gate (GATE.md): three phone sizes, in Chromium (Android Chrome) and WebKit (iOS Safari).
const sizes = [
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
];
const engines = [
  { name: "chromium", browserName: "chromium" as const },
  { name: "webkit", browserName: "webkit" as const },
];

export default defineConfig({
  testDir: "e2e",
  testMatch: "gate.spec.ts",
  timeout: 240_000,
  workers: 3,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4173" },
  webServer: { command: "npx vite preview --port 4173 --strictPort", port: 4173, reuseExistingServer: !process.env.CI },
  projects: engines.flatMap((e) =>
    sizes.map((s) => ({
      name: `${e.name}-${s.name}`,
      use: {
        browserName: e.browserName,
        viewport: { width: s.width, height: s.height },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    })),
  ),
});
