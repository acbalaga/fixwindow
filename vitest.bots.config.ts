import { defineConfig } from "vitest/config";

// Bot tuning table: `npm run bots`.
export default defineConfig({ test: { include: ["scripts/**/*.test.ts"], testTimeout: 120_000 } });
