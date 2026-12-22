import { OUTCOMES, type RunSummary } from "./sim";

/** The daily run follows the Manila calendar day, so everyone shares one shift per day. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Day #1 is the first day of the game. Change this once at launch if the numbering should start then. */
export const EPOCH_DAY = "2026-12-11";

export function manilaDate(now: Date): string {
  return new Date(now.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}

export function dayNumber(date: string): number {
  const a = Date.parse(`${EPOCH_DAY}T00:00:00Z`);
  const b = Date.parse(`${date}T00:00:00Z`);
  return Math.floor((b - a) / DAY_MS) + 1;
}

export interface DailyRecord {
  run: RunSummary;
  final: boolean;
}

/** Read a saved shift. Storage belongs to the player and may hold an older build's record or a hand edit, so check every field. */
export function parseDaily(raw: string | null): DailyRecord | null {
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as DailyRecord | null;
    const run = rec?.run;
    if (!rec || !run || typeof rec.final !== "boolean" || typeof run.tripped !== "boolean") return null;
    const numbers = [run.value, run.uptime, run.breakdowns].every((n) => Number.isFinite(n));
    const outcomes = Array.isArray(run.outcomes) && run.outcomes.length < 200 && run.outcomes.every((o) => typeof o === "string" && Object.hasOwn(OUTCOMES, o));
    return numbers && outcomes ? rec : null;
  } catch {
    return null;
  }
}
