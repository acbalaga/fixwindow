/** The words and questions of the P-F curve lessons. learn.ts puts them on screen. */
import { OUTCOMES, OUTPUT_PER_SECOND, type Kind, type Outcome } from "./sim";

export type Figure = "curve" | "signs" | "interval" | "cost" | "walkdown" | "world";
export interface Lesson {
  id: string;
  title: string;
  blurb: string;
  /** Machine on the stage above the lesson. */
  kind: Kind;
  figure: Figure;
  body: string[];
  takeaway: string;
  quiz: { q: string; options: { text: string; right?: true; why: string }[] };
}

export const LESSONS: Lesson[] = [
  {
    id: "curve",
    title: "What the P-F curve is",
    blurb: "One picture of how things fail.",
    kind: "pump",
    figure: "curve",
    body: [
      "Most machines don't go from fine to broken in one step. Something starts to wear, the signs get stronger, and then it stops doing its job.",
      "Two points matter. P, for potential failure, is the first moment you could detect the trouble. F, for functional failure, is when the machine can no longer do what you need. The time between them is your window to act.",
    ],
    takeaway: "P is when you can know. F is when it's too late. Everything useful happens in between.",
    quiz: {
      q: "A bearing starts to make a faint new vibration. The pump still pumps normally. Where is it on the curve?",
      options: [
        { text: "Past F, it has failed", why: "It still does its job, so it hasn't reached functional failure." },
        { text: "Between P and F", right: true, why: "Right. The fault can be detected and the pump still works. This is the window." },
        { text: "Before P, it's healthy", why: "The vibration is a sign you can detect, so P has already passed." },
      ],
    },
  },
  {
    id: "signs",
    title: "The signs, from first to last",
    blurb: "Quiet clues come early. Loud ones come late.",
    kind: "gearbox",
    figure: "signs",
    body: [
      "The better your senses, the earlier you find P. Lab tests and instruments notice a fault long before a person standing beside the machine does.",
      "Drag the slider and watch the clues appear on this gearbox. The order here is typical for worn gears. Other faults give other clues, and some skip a few.",
    ],
    takeaway: "By the time you can hear it or feel the heat, most of the window is gone.",
    quiz: {
      q: "Which clue usually leaves you the most time to plan a gearbox repair?",
      options: [
        { text: "Metal particles in an oil sample", right: true, why: "Right. Wear shows up in the oil before the gearbox shakes or heats up." },
        { text: "A grinding noise", why: "Noise you can hear without instruments comes late. The teeth are already badly worn." },
        { text: "Smoke", why: "That's right before F. Now it's an emergency, not a plan." },
      ],
    },
  },
  {
    id: "interval",
    title: "How often to look",
    blurb: "Checks must fit inside the window.",
    kind: "fan",
    figure: "interval",
    body: [
      "Say this fan takes 8 weeks to go from first sign to failure. If you check it every so often, the worst luck is a fault that starts right after you looked. You only find it at the next check.",
      "Change the time between checks and see how much warning is left on that worst day.",
    ],
    takeaway: "Check more often than the P-F window is long, and leave enough time to get the part and do the job. Half the window is a common starting point.",
    quiz: {
      q: "The window is 6 weeks and a spare takes 3 weeks to arrive. Which check interval still works on the worst day?",
      options: [
        { text: "Every 6 weeks", why: "The fault could run the whole 6 weeks unseen. No time left for the spare." },
        { text: "Every 4 weeks", why: "Worst case you find it with 2 weeks left, and the spare takes 3." },
        { text: "Every 2 weeks", right: true, why: "Right. Worst case leaves 4 weeks: 3 for the spare and 1 to do the work." },
      ],
    },
  },
  {
    id: "cost",
    title: "Too early costs money too",
    blurb: "Replacing good parts isn't free, or safe.",
    kind: "transformer",
    figure: "cost",
    body: [
      "It's tempting to fix everything on a fixed date, just in case. But you throw away good life, and opening up a healthy machine can put a fault in. In this game that happens 15% of the time.",
      "Real data backs this up. A 1978 study of airline equipment found that only about 11 in 100 kinds of parts had a wear-out age where replacing them on schedule could help. For 68 in 100, failures were most likely when the part was new.",
      "Pick a moment to fix and compare the cost. These are the game's numbers: parts, plus output lost while the machine is stopped.",
    ],
    takeaway: "The cheapest fix comes after P and well before F.",
    quiz: {
      q: "A healthy machine gets a full overhaul because the calendar says so. What's the main risk?",
      options: [
        { text: "None, more maintenance is always better", why: "You spent parts and downtime on a machine that needed neither, and may have added a fault." },
        { text: "The work itself can cause a new failure", right: true, why: "Right. A pinched seal or a loose bolt can turn a healthy machine into a sick one." },
        { text: "The machine will run too well", why: "If only. The real risk is a fault added during the work." },
      ],
    },
  },
  {
    id: "walkdown",
    title: "What the sensors miss",
    blurb: "Walk the plant. Look, listen, smell.",
    kind: "pump",
    figure: "walkdown",
    body: [
      "A sensor only sees what it was built to measure. A vibration sensor won't report a dripping seal, and a flat line on the screen doesn't prove the machine is fine.",
      "It works the other way too. Sensors fail and raise alarms for nothing. Before you open up a machine, confirm the fault a second way. In the game, that's the scan.",
      "Pick a machine and look for the sign its reading doesn't show.",
    ],
    takeaway: "Trust the trend, check it with your own eyes, and confirm before you take a machine apart.",
    quiz: {
      q: "An alarm goes off, but the reading is flat and the machine looks normal. What first?",
      options: [
        { text: "Replace the part now", why: "That's a too-early fix if the alarm is wrong." },
        { text: "Ignore it", why: "It could be real. Ignoring alarms is how plants get used to them." },
        { text: "Check it another way", right: true, why: "Right. A quick second check tells a bad sensor from a real fault." },
      ],
    },
  },
  {
    id: "world",
    title: "Out in the real world",
    blurb: "You already use this at home.",
    kind: "inverter",
    figure: "world",
    body: ["In the game a window lasts seconds. Real ones run from minutes to years. Once you know the shape, you'll see it everywhere."],
    takeaway: "Find P early, know how long the window is, and act inside it.",
    quiz: {
      q: "Your brakes start to squeal. In P-F terms, what is the squeal?",
      options: [
        { text: "P, a warning with time to act", right: true, why: "Right. Many brake pads have a metal tab that squeals on purpose while there's still pad left." },
        { text: "F, the brakes have failed", why: "They still stop the car. F is when they can't. Book the repair now, while you have the window." },
        { text: "Nothing, brakes just do that", why: "Some noise is harmless, but a new squeal is often the wear warning. Get it checked." },
      ],
    },
  },
];

/** Gearbox clues in the order they usually show, by share of the window used up. */
export const CLUES: { from: number; name: string; how: string }[] = [
  { from: 0.03, name: "Metal in the oil", how: "Lab sample" },
  { from: 0.2, name: "New vibration pattern", how: "Vibration sensor" },
  { from: 0.45, name: "Case runs hotter", how: "Thermometer or heat camera" },
  { from: 0.65, name: "Grinding noise", how: "Your ears" },
  { from: 0.85, name: "Shaking and smoke", how: "Anyone walking past" },
];

export const WINDOW_WEEKS = 8;
/** Worst case for a fault that starts right after a check: weeks of warning left, 0 if it can fail unseen. */
export function worstWarning(everyWeeks: number, windowWeeks = WINDOW_WEEKS): number {
  return Math.max(0, windowWeeks - everyWeeks);
}

/** What one fix costs in the game: parts plus the output lost while stopped. */
export function fixCost(o: Outcome): number {
  return OUTCOMES[o].parts + OUTCOMES[o].down * OUTPUT_PER_SECOND;
}

export const WALKDOWN: Record<Kind, string> = {
  pump: "Water drips from the shaft seal while the vibration stays flat. A small leak today can wash out the bearing next.",
  fan: "The wire guard has worked loose and rattles. The wheel is still balanced, so the reading looks fine.",
  gearbox: "Oil seeps from the bottom seam. Temperature only climbs once the level is low, and by then the gears are short of oil.",
  transformer: "One patch of the tank wall runs hot. A heat camera finds it before the oil sample does.",
  inverter: "Smoke curls from the roof vent and the metal beside it is scorched. The output still looks smooth.",
};

export const HOME: { thing: string; p: string; f: string }[] = [
  { thing: "Car tyres", p: "Tread worn down to the marker bars", f: "No grip in the rain, or a blowout" },
  { thing: "Smoke alarm", p: "A chirp every minute", f: "Silent when there's a fire" },
  { thing: "Phone battery", p: "Needs charging by lunch", f: "Shuts off without warning" },
];
export const PLANT_TIMES: { thing: string; p: string; time: string }[] = [
  { thing: "Pump or fan bearing", p: "Vibration", time: "Weeks to months" },
  { thing: "Gearbox", p: "Metal in the oil", time: "Weeks to months" },
  { thing: "Transformer", p: "Gas dissolved in the oil", time: "Minutes to years, by fault type" },
  { thing: "Inverter capacitor", p: "Rising ripple", time: "Months" },
];
export const SOURCES = [
  "Nowlan and Heap, Reliability-Centered Maintenance, 1978. The airline study.",
  "SAE JA1011 and JA1012. What counts as reliability-centred maintenance, including check intervals and the P-F window.",
  "IEC 60300-3-11. Reliability-centred maintenance.",
  "ISO 17359. Condition monitoring of machines.",
];

/** Ids of finished lessons from storage. Anything unexpected is dropped. */
export function parseDone(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? LESSONS.map((l) => l.id).filter((id) => v.includes(id)) : [];
  } catch {
    return [];
  }
}
