/**
 * Automatic push notifications (Admin -> Messages -> Automatic pushes) and the gentle re-asking of
 * members who have not turned on notifications or connected Apple Health. Pure rules, tested.
 */

export type PushRuleKey =
  | "morning"
  | "midday"
  | "evening"
  | "weekly_wrap"
  | "workout"
  | "checkin_monday"
  | "restart"
  | "measurements";

export interface PushRule {
  on: boolean;
  /** Member's local hour (0-23) it goes out from. Not used by rules with their own timing. */
  hour: number;
  /** Days it can go out, 0 = Monday ... 6 = Sunday. */
  days: number[];
  title: string;
  body: string;
  /** Body used when the member has not started a training yet (morning only). */
  bodyNoTraining?: string;
  link: string;
}

export interface PushSettings {
  rules: Record<PushRuleKey, PushRule>;
  /** At most this many automatic pushes per member per day (announcements and coach messages not counted). */
  maxPerDay: number;
  /** Ask again (our own popup) every N days until notifications / Apple Health are on. */
  reaskDays: number;
  /** Stop asking after this many popups (0 = never stop). */
  reaskMax: number;
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** What each automatic push is for, in plain words (shown in Admin). */
export const PUSH_RULE_INFO: Record<
  PushRuleKey,
  { label: string; when: string; skip: string; fixedTime?: boolean; pref: string }
> = {
  morning: {
    label: "Morning: start your day",
    when: "Every chosen day at the hour below (her own time zone)",
    skip: "Skipped if she already finished a workout today or got her workout reminder.",
    pref: "Workout reminders",
  },
  midday: {
    label: "Midday: water and meals",
    when: "Every chosen day at the hour below",
    skip: "Skipped if she already logged 1.5 L of water today.",
    pref: "Workout reminders",
  },
  evening: {
    label: "Evening: daily check-in",
    when: "Every chosen day at the hour below",
    skip: "Skipped if she already did today's check-in.",
    pref: "Workout reminders",
  },
  weekly_wrap: {
    label: "End of week: progress photos",
    when: "On the chosen day(s) at the hour below",
    skip: "Skipped if she already added progress photos this week.",
    pref: "Weekly check-in",
  },
  workout: {
    label: "Workout day reminder",
    when: "At the reminder time she chose in the questionnaire, on her planned workout days",
    skip: "Only on days with a planned workout she has not done yet.",
    fixedTime: true,
    pref: "Workout reminders",
  },
  checkin_monday: {
    label: "Monday: weekly check-in",
    when: "Monday morning from 9:00, for the week that just ended",
    skip: "Skipped if last week's check-in is done or she joined today.",
    fixedTime: true,
    pref: "Weekly check-in",
  },
  restart: {
    label: "Quiet for 3 days: pick up where you left off",
    when: "Once per quiet stretch, from 9:00",
    skip: "Only after 3 days without opening the app.",
    fixedTime: true,
    pref: "Workout reminders",
  },
  measurements: {
    label: "Monthly measurements",
    when: "Days 1 to 7 of the month, from 10:00",
    skip: "Only if she has no measurements in the last 30 days.",
    fixedTime: true,
    pref: "always",
  },
};

export const DEFAULT_PUSH_SETTINGS: PushSettings = {
  maxPerDay: 3,
  reaskDays: 3,
  reaskMax: 10,
  rules: {
    morning: {
      on: true,
      hour: 7,
      days: EVERY_DAY,
      title: "Good morning, {{first_name}}",
      body: "Start your day strong: {{next_lesson}} in {{training}} is waiting for you.",
      bodyNoTraining:
        "Start your day strong: pick a training and do your first session today.",
      link: "{{next_link}}",
    },
    midday: {
      on: true,
      hour: 12,
      days: EVERY_DAY,
      title: "Midday check, {{first_name}}",
      body: "Add your water for today and keep track of what you have eaten so far.",
      link: "/home",
    },
    evening: {
      on: true,
      hour: 19,
      days: EVERY_DAY,
      title: "How did today go?",
      body: "Take 30 seconds for your daily check-in. Your coach sees it.",
      link: "/home",
    },
    weekly_wrap: {
      on: true,
      hour: 18,
      days: [6],
      title: "Your week is done. How was it?",
      body: "Upload this week's progress photos so you can see the change week by week.",
      link: "/progress/photos",
    },
    workout: {
      on: true,
      hour: 7,
      days: EVERY_DAY,
      title: "{{first_name}}, today's session is ready",
      body: "A short session keeps your week on track.",
      link: "/home",
    },
    checkin_monday: {
      on: true,
      hour: 9,
      days: [0],
      title: "Your weekly check-in is ready",
      body: "How was last week? It takes about a minute.",
      link: "/accountability/checkin?week=last",
    },
    restart: {
      on: true,
      hour: 9,
      days: EVERY_DAY,
      title: "{{first_name}}, pick up where you left off",
      body: "One short session is a great restart.",
      link: "/home",
    },
    measurements: {
      on: true,
      hour: 10,
      days: EVERY_DAY,
      title: "Time for your monthly measurements?",
      body: "Optional. It only takes a minute.",
      link: "/progress",
    },
  },
};

export const PUSH_RULE_KEYS = Object.keys(DEFAULT_PUSH_SETTINGS.rules) as PushRuleKey[];

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};
const text = (v: unknown, max: number, fallback: string) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback;

/** Saved settings (any shape) merged over the defaults, every value checked. */
export function mergePushSettings(saved: unknown): PushSettings {
  const s = (saved && typeof saved === "object" ? saved : {}) as Partial<
    Omit<PushSettings, "rules">
  > & { rules?: Record<string, Partial<PushRule>> };
  const d = DEFAULT_PUSH_SETTINGS;
  const rules = {} as Record<PushRuleKey, PushRule>;
  for (const key of PUSH_RULE_KEYS) {
    const def = d.rules[key];
    const r = s.rules?.[key] ?? {};
    const days = Array.isArray(r.days)
      ? [
          ...new Set(
            r.days.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6),
          ),
        ]
      : def.days;
    rules[key] = {
      on: typeof r.on === "boolean" ? r.on : def.on,
      hour: clampInt(r.hour, 0, 23, def.hour),
      days: days.length ? days.sort() : def.days,
      title: text(r.title, 80, def.title),
      body: text(r.body, 240, def.body),
      ...(def.bodyNoTraining !== undefined
        ? { bodyNoTraining: text(r.bodyNoTraining, 240, def.bodyNoTraining) }
        : {}),
      link: pushRuleLink(r.link) ?? def.link,
    };
  }
  return {
    rules,
    maxPerDay: clampInt(s.maxPerDay, 1, 10, d.maxPerDay),
    reaskDays: clampInt(s.reaskDays, 1, 30, d.reaskDays),
    reaskMax: clampInt(s.reaskMax, 0, 100, d.reaskMax),
  };
}

/** Only pages inside the app (or the {{next_link}} placeholder). */
export function pushRuleLink(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (t === "{{next_link}}") return t;
  return t.startsWith("/") && !t.startsWith("//") && t.length <= 200 ? t : null;
}

/**
 * True when a timed rule should go out in this hourly run: it is on, today is one of its days and
 * her local hour is the chosen hour or up to 2 hours after (so a late run still catches up, but never
 * at night). The send itself is once per day (de-duplicated by key).
 */
export function pushRuleDue(
  rule: PushRule,
  localHour: number,
  dayOfWeek: number,
): boolean {
  return (
    rule.on &&
    rule.days.includes(dayOfWeek) &&
    localHour >= rule.hour &&
    localHour < rule.hour + 3
  );
}

/** Fills {{first_name}}, {{training}}, {{next_lesson}}, {{next_link}}. Unknown names become empty. */
export function fillPush(
  template: string,
  vars: Record<string, string | undefined>,
): string {
  return template
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? "")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/,+([.!?]|$)/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Our own "please turn this on" popup (never Apple's, which iOS shows only once): due when it has
 * never been shown, or `reaskDays` have passed since the last one, until `reaskMax` popups.
 */
export function reaskDue(
  last: number | null,
  count: number,
  now: number,
  s: Pick<PushSettings, "reaskDays" | "reaskMax">,
): boolean {
  if (s.reaskMax > 0 && count >= s.reaskMax) return false;
  if (!last) return true;
  return now - last >= s.reaskDays * 86_400_000;
}
