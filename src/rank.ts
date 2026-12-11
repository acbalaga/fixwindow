/** Rank tiers by value. Thresholds come from the tuning bots (npm run bots, 200 seeds):
 *  doing nothing or repairing only breakdowns lands under 1,000, timer tapping around 1,300 to 1,500,
 *  fixing on visible signs around 3,000, inspecting and fixing on faint signs around 3,150. */
export const RANKS: { min: number; name: string; quip: string }[] = [
  { min: -Infinity, name: "Run to failure", quip: "The plant ran. Then it didn't." },
  { min: 1200, name: "Firefighter", quip: "Busy all shift, mostly with fires." },
  { min: 2000, name: "Scheduler", quip: "Right on time. Not always on the right machine." },
  { min: 2600, name: "Planner", quip: "Most of the fixes landed inside the window." },
  { min: 3250, name: "Reliability lead", quip: "A quiet shift. That was you." },
];

function tier(value: number) {
  let t = RANKS[0]!;
  for (const r of RANKS) if (value >= r.min) t = r;
  return t;
}

export function rankFor(value: number): string {
  return tier(value).name;
}

/** One dry line under the rank on the result screen. */
export function quipFor(value: number, tripped: boolean): string {
  return tripped ? "Three machines down at once. Someone will want a report." : tier(value).quip;
}
