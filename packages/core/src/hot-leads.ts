/**
 * "5 to contact today": which people are closest to buying, from what they did in the last 14 days.
 * Members, clients and lost leads are left out before this. Pure and tested.
 */
import { CALL_QUIET_DAYS } from "./followup";

export const HOT_LEADS_PER_DAY = 5;
/** Only what happened in this many days counts. */
export const HOT_WINDOW_DAYS = 14;
/** Below this someone is not "hot": better a short list than a padded one. */
export const HOT_MIN_SCORE = 20;

export type HotSignalKind =
  "checkout" | "asked" | "consult_done" | "trained" | "no_show" | "looked" | "clicked";

export interface HotSignal {
  kind: HotSignalKind;
  /** When it last happened (ISO). */
  at: string;
  /** trained: how many different days. */
  days?: number;
  /** checkout: what they were about to buy. */
  what?: string;
}

export interface HotCandidate {
  key: string;
  name: string;
  first: string;
  phone: string | null;
  email: string | null;
  contactId: string | null;
  userId: string | null;
  signals: HotSignal[];
  lastContact: { at: string; reached: boolean } | null;
}

export type HotLead = HotCandidate & { score: number; reasons: string[]; opener: string };

const DAY = 86_400_000;

function points(s: HotSignal): number {
  switch (s.kind) {
    case "checkout":
      return 50;
    case "asked":
      return 40;
    case "consult_done":
      return 35;
    case "trained":
      return (s.days ?? 1) >= 3 ? 40 : (s.days ?? 1) === 2 ? 30 : 10;
    case "no_show":
      return 25;
    case "looked":
      return 15;
    case "clicked":
      return 10;
  }
}

/** Fresh counts in full, the last week a little less, older half. Outside the window: nothing. */
function freshness(at: string, now: Date): number {
  const days = (now.getTime() - new Date(at).getTime()) / DAY;
  if (days > HOT_WINDOW_DAYS) return 0;
  return days <= 2 ? 1 : days <= 7 ? 0.8 : 0.5;
}

/** Does this text ask about price or membership? */
export const asksAboutPrice = (text: string | null | undefined): boolean =>
  /\b(pric(e|es|ing)|costs?|how much|fees?|charges?|memberships?|member access|per month|monthly|kinn(a|e|i))\b/i.test(
    text ?? "",
  );

export function hotReason(s: HotSignal): string {
  switch (s.kind) {
    case "checkout":
      return `Opened the ${s.what ?? "CK Membership"} checkout but did not pay`;
    case "asked":
      return "Asked about membership, price or coaching";
    case "consult_done":
      return "Had a consultation, not a client yet";
    case "trained":
      return (s.days ?? 1) > 1
        ? `Trained on ${s.days} days in the last 2 weeks`
        : "Did a first workout";
    case "no_show":
      return "Missed their consultation";
    case "looked":
      return "Looked at the member trainings";
    case "clicked":
      return "Clicked a link in our email";
  }
}

/**
 * A first WhatsApp message to start from, by the strongest reason. It never says what we saw them
 * do (that feels like being watched); the coach reads it over before sending.
 */
export function hotOpener(kind: HotSignalKind, first: string): string {
  const hi = `Hi${first ? ` ${first}` : ""}, it's Chanveer from Chardikala Fitness.`;
  switch (kind) {
    case "checkout":
    case "looked":
    case "clicked":
      return `${hi} Are you thinking about training with us? Tell me your goal and I can help you pick what fits. Happy to answer any questions.`;
    case "asked":
      return `${hi} Thank you for your message. I'd love to help. What is your main goal right now?`;
    case "consult_done":
      return `${hi} It was lovely talking with you. Do you have any questions before you get started?`;
    case "no_show":
      return `${hi} Sorry we missed each other for your consultation. Would you like to pick a new time?`;
    case "trained":
      return `${hi} Great work on your training! How are the workouts feeling so far?`;
  }
}

/**
 * The hottest people first. Someone who was reached rests for 7 days, unless they open checkout or
 * ask a question after that; nobody comes back on the same day (`contactedToday` holds their keys).
 */
export function rankHotLeads(
  people: HotCandidate[],
  now: Date,
  limit: number,
  contactedToday: ReadonlySet<string> = new Set(),
): HotLead[] {
  const out: (HotLead & { latest: string })[] = [];
  for (const p of people) {
    if ((!p.phone && !p.email) || contactedToday.has(p.key)) continue;
    // The best signal of each kind counts once.
    const best = new Map<HotSignalKind, { s: HotSignal; pts: number }>();
    for (const s of p.signals) {
      const pts = points(s) * freshness(s.at, now);
      if (pts > (best.get(s.kind)?.pts ?? 0)) best.set(s.kind, { s, pts });
    }
    const list = [...best.values()].sort((a, b) => b.pts - a.pts);
    const score = Math.round(list.reduce((n, x) => n + x.pts, 0));
    if (score < HOT_MIN_SCORE) continue;
    const c = p.lastContact;
    if (c?.reached && now.getTime() - new Date(c.at).getTime() < CALL_QUIET_DAYS * DAY) {
      const again = p.signals.some(
        (s) =>
          (s.kind === "checkout" || s.kind === "asked") &&
          new Date(s.at).getTime() > new Date(c.at).getTime(),
      );
      if (!again) continue;
    }
    out.push({
      ...p,
      score,
      reasons: list.map((x) => hotReason(x.s)),
      opener: hotOpener(list[0].s.kind, p.first),
      latest: list.reduce((m, x) => (x.s.at > m ? x.s.at : m), ""),
    });
  }
  return out
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.latest.localeCompare(a.latest) ||
        a.key.localeCompare(b.key),
    )
    .slice(0, Math.max(0, limit))
    .map(({ latest: _latest, ...p }) => p);
}
