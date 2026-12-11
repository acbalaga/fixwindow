import { rankFor } from "./rank";
import type { Outcome, RunSummary } from "./sim";

export const GAME_NAME = "Fix Window";

export const SQUARE: Record<Outcome, string> = {
  early: "🟦",
  good: "🟩",
  close: "🟨",
  tooEarly: "⬜",
  breakdown: "🟥",
};

/**
 * The text people paste into a chat. Nothing personal, no tracking.
 * Example:
 *   Fix Window #12 · 3,140 · Planner
 *   🟩🟩🟦🟩⬜🟩🟨🟩🟥🟩🟩
 *   Uptime 93% · 1 breakdown
 */
export function shareText(day: number, run: RunSummary, url?: string): string {
  const squares = run.outcomes.map((o) => SQUARE[o]).join("") || "No fixes";
  const brk = run.breakdowns === 1 ? "1 breakdown" : `${run.breakdowns} breakdowns`;
  const lines = [
    `${GAME_NAME} #${day} · ${run.value.toLocaleString("en-US")} · ${rankFor(run.value)}`,
    squares,
    `Uptime ${run.uptime}% · ${brk}${run.tripped ? " · plant tripped" : ""}`,
  ];
  if (url) lines.push(url);
  return lines.join("\n");
}
