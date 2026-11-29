/**
 * Apple Health in the iPhone app (1.0.2+): pure rules for what the phone sends and what we save.
 * The phone sends Apple's own daily step totals (already de-duplicated between iPhone and Apple Watch)
 * and the latest body weight; the server never lowers a number the member entered herself.
 */
import { addDays, daysBetween } from "./dates";

export interface HealthDay {
  date: string;
  steps: number;
}

export interface HealthWeight {
  date: string;
  kg: number;
}

/** How far back a sync may fill in steps (today plus the 6 days before). */
export const HEALTH_STEP_DAYS = 7;
/** A weight older than this is not added as a weigh-in. */
export const HEALTH_WEIGHT_DAYS = 30;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function inWindow(date: string, today: string, days: number): boolean {
  if (!DAY.test(date)) return false;
  const back = daysBetween(date, today);
  return back >= 0 && back < days;
}

/** Keeps valid days inside the window, rounds steps, caps them at 100,000 and keeps one per day. */
export function cleanHealthSteps(
  input: unknown,
  today: string,
  days = HEALTH_STEP_DAYS,
): HealthDay[] {
  if (!Array.isArray(input)) return [];
  const byDate = new Map<string, number>();
  for (const item of input.slice(0, 60)) {
    const d = (item as { date?: unknown })?.date;
    const s = Number((item as { steps?: unknown })?.steps);
    if (typeof d !== "string" || !inWindow(d, today, days)) continue;
    if (!Number.isFinite(s) || s < 0) continue;
    const steps = Math.min(100000, Math.round(s));
    byDate.set(d, Math.max(byDate.get(d) ?? 0, steps));
  }
  return [...byDate.entries()]
    .map(([date, steps]) => ({ date, steps }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Days to save: only where Apple Health has MORE steps than we already have, so a number the member
 * typed (for example from a walk without her phone) is never lowered, and days with 0 steps are skipped.
 */
export function stepUpdates(
  existing: Record<string, number>,
  incoming: HealthDay[],
): HealthDay[] {
  return incoming.filter((d) => d.steps > 0 && d.steps > (existing[d.date] ?? 0));
}

/** The latest weight from Apple Health, if it is recent and believable (35 to 300 kg). */
export function cleanHealthWeight(
  input: unknown,
  today: string,
  days = HEALTH_WEIGHT_DAYS,
): HealthWeight | null {
  const d = (input as { date?: unknown })?.date;
  const kg = Number((input as { kg?: unknown })?.kg);
  if (typeof d !== "string" || !inWindow(d, today, days)) return null;
  if (!Number.isFinite(kg) || kg < 35 || kg > 300) return null;
  return { date: d, kg: Math.round(kg * 10) / 10 };
}

/** The first day a sync asks the phone about (inclusive). */
export function healthSyncStart(today: string, days = HEALTH_STEP_DAYS): string {
  return addDays(today, -(days - 1));
}
