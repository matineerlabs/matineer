/**
 * Unified break configuration source of truth for Matineer marathon planning.
 * Contains core domain types and configurations free from presentation/styling concerns.
 */

export type BreakIntent = "Lunch" | "Dinner" | "Intermission";

export const BREAK_INTENT_VALUES: readonly BreakIntent[] = [
  "Lunch",
  "Dinner",
  "Intermission",
] as const;

export interface BreakIntentDefinition {
  intent: BreakIntent;
  title: string;
  windowStart: number;
  windowEnd: number;
  defaultSize: string;
  sizes: string[];
  sizeRanges: Record<string, [number, number]>;
  allowMultiple: boolean;
}

const SHARED_SIZE_RANGES = {
  "15m": [10, 25],
  "30m": [25, 45],
  "45m": [35, 60],
  "1h": [50, 90],
  "1.5h": [75, 110],
  "2h": [105, 150],
  "3h": [165, 210],
} satisfies Record<string, [number, number]>;

type BreakSizeKey = keyof typeof SHARED_SIZE_RANGES;

function pickSizeRanges(sizes: readonly BreakSizeKey[]): Record<string, [number, number]> {
  return Object.fromEntries(sizes.map((s) => [s, SHARED_SIZE_RANGES[s]]));
}

const MEAL_SIZES: BreakSizeKey[] = ["30m", "45m", "1h", "1.5h"];
const INTERMISSION_SIZES: BreakSizeKey[] = ["15m", "30m", "1h", "2h", "3h"];

export const BREAK_INTENTS_MAP: Record<BreakIntent, BreakIntentDefinition> = {
  Lunch: {
    intent: "Lunch",
    title: "Lunch Break",
    windowStart: 660, // 11:00 AM
    windowEnd: 870,   // 2:30 PM
    defaultSize: "1h",
    sizes: MEAL_SIZES,
    sizeRanges: pickSizeRanges(MEAL_SIZES),
    allowMultiple: false,
  },
  Dinner: {
    intent: "Dinner",
    title: "Dinner Break",
    windowStart: 1020, // 5:00 PM
    windowEnd: 1230,  // 8:30 PM
    defaultSize: "1h",
    sizes: MEAL_SIZES,
    sizeRanges: pickSizeRanges(MEAL_SIZES),
    allowMultiple: false,
  },
  Intermission: {
    intent: "Intermission",
    title: "Break",
    windowStart: 0,
    windowEnd: 1800,
    defaultSize: "1h",
    sizes: INTERMISSION_SIZES,
    sizeRanges: pickSizeRanges(INTERMISSION_SIZES),
    allowMultiple: true,
  },
};

export function isBreakIntent(val: string): val is BreakIntent {
  return val in BREAK_INTENTS_MAP;
}

export function getBreakDisplayName(intentOrLabel: string): string {
  return intentOrLabel === "Intermission" || intentOrLabel === "Quick Breather"
    ? "Break"
    : intentOrLabel;
}

const LEGACY_BREAK_SIZE_ALIASES: Record<string, BreakSizeKey> = {
  "60m": "1h",
  "90m": "1.5h",
};

export function resolveBreakDuration(intent: BreakIntent, size: string): [number, number] {
  const def = BREAK_INTENTS_MAP[intent];
  if (!def) return [30, 60];
  const normalizedSize = LEGACY_BREAK_SIZE_ALIASES[size] ?? size;
  return def.sizeRanges[normalizedSize] ?? def.sizeRanges[def.defaultSize] ?? [30, 60];
}

export const DEFAULT_BREAK_SIZES: Record<BreakIntent, string> = {
  Lunch: BREAK_INTENTS_MAP.Lunch.defaultSize,
  Dinner: BREAK_INTENTS_MAP.Dinner.defaultSize,
  Intermission: BREAK_INTENTS_MAP.Intermission.defaultSize,
};

export function getDefaultBreakSize(intent: string): string {
  if (isBreakIntent(intent)) {
    return BREAK_INTENTS_MAP[intent].defaultSize;
  }
  return "1h";
}
