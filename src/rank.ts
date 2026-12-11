/** Rank tiers by value. Thresholds come from the tuning bots (npm run bots, 200 seeds):
 *  doing nothing or repairing only breakdowns lands under 1,000, timer tapping around 1,300 to 1,500,
 *  fixing on visible signs around 3,000, inspecting and fixing on faint signs around 3,150. */
export const RANKS: { min: number; name: string }[] = [
  { min: -Infinity, name: "Run to failure" },
  { min: 1200, name: "Firefighter" },
  { min: 2000, name: "Scheduler" },
  { min: 2600, name: "Planner" },
  { min: 3250, name: "Reliability lead" },
];

export function rankFor(value: number): string {
  let name = RANKS[0]!.name;
  for (const r of RANKS) if (value >= r.min) name = r.name;
  return name;
}
