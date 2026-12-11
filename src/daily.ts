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
