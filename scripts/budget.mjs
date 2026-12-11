// Fails the build if the game grows past its size budget. Usage: node scripts/budget.mjs dist
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dir = process.argv[2] ?? "dist";
const LIMITS = { totalBytes: 500_000, jsGzipBytes: 60_000 };
let total = 0;
let jsGz = 0;
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const buf = readFileSync(p);
      total += buf.length;
      if (p.endsWith(".js")) jsGz += gzipSync(buf).length;
    }
  }
};
walk(dir);
console.log(`total ${total} B (limit ${LIMITS.totalBytes}), js gzip ${jsGz} B (limit ${LIMITS.jsGzipBytes})`);
if (total > LIMITS.totalBytes || jsGz > LIMITS.jsGzipBytes) {
  console.error("Over budget.");
  process.exit(1);
}
