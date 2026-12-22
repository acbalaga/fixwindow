import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Release gate: English only, and generic plant machines with no real brands or sites.
const files = [
  "index.html",
  "public/manifest.webmanifest",
  ...readdirSync(new URL("../src", import.meta.url)).filter((f) => f.endsWith(".ts")).map((f) => `src/${f}`),
];
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

/** Every quoted string and every bit of text between tags: what a player can read. */
function playerText(f: string): string[] {
  const src = read(f);
  const out: string[] = [];
  for (const m of src.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) out.push(m[1] ?? m[2] ?? m[3] ?? "");
  if (f.endsWith(".html")) for (const m of src.matchAll(/>([^<>]+)</g)) out.push(m[1]!);
  return out;
}
const words = (s: string) => s.split(/[^A-Za-z]+/).filter(Boolean);

const TAGALOG = new Set(
  `ang ng mga sa na ay po opo salamat kuya ate ninong ninang pamasko sakto ayos sige tara galing sayang naman lang talaga
  hindi oo wala meron ito iyan yan ka ko mo kami tayo sila natin ba pa din rin kasi pero para gawa ayusin sira makina bomba
  bentilador magaling ingat bilis dali hala grabe naku ano bakit saan kailan sino paano pwede puwede kuryente tubig init`.split(/\s+/),
);
/** Extra names to keep out of the game, one per line. The list itself is private, so git ignores the file. */
function privateWords(): string[] {
  const f = new URL("private-words.txt", import.meta.url);
  return existsSync(f) ? readFileSync(f, "utf8").toLowerCase().split(/\s+/).filter(Boolean) : [];
}
const BRANDS = [
  "siemens", "abb", "vestas", "huawei", "sungrow", "schneider", "caterpillar", "cummins", "grundfos", "flowserve", "hitachi",
  "mitsubishi", "toshiba", "nordex", "goldwind", "envision", "tesla", "byd", "catl", "fluence", "wartsila", "emerson",
  "honeywell", "yokogawa", "skf", "timken", "weg", "danfoss", "eaton", "sma", "fronius", "enphase", "solaredge", "jinko",
  "longi", "trina", "canadian",
  ...privateWords(),
];

describe("player-facing text", () => {
  const hits = (test: (w: string) => boolean) =>
    files.flatMap((f) => playerText(f).flatMap((s) => words(s).filter(test).map((w) => `${f}: "${w}" in "${s.slice(0, 60)}"`)));

  it("has no Tagalog words", () => {
    expect(hits((w) => TAGALOG.has(w.toLowerCase()))).toEqual([]);
  });
  it("names no real equipment brands or plant sites", () => {
    expect(hits((w) => BRANDS.includes(w.toLowerCase()) || w === "GE")).toEqual([]);
  });
  it("only uses the five generic machine types", () => {
    const sim = read("src/sim.ts");
    expect(sim).toContain(`export const PLANT: Kind[] = ["pump", "fan", "gearbox", "transformer", "inverter"];`);
  });
});
