/** Help requests: how a member sees them, and when a new one is a repeat of an old one. */

export type SupportStatus = "open" | "in_progress" | "resolved";

/** At most this many new requests per member in any 24 hours (repeats of an open one do not count). */
export const SUPPORT_DAILY_LIMIT = 5;

/** A request with the same topic and words as an open one, sent within this long, is a repeat. */
export const SUPPORT_REPEAT_HOURS = 24;

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  open: "Received",
  in_progress: "In progress",
  resolved: "Solved",
};

export function supportStatusLabel(status: string): string {
  return SUPPORT_STATUS_LABEL[status as SupportStatus] ?? "Received";
}

/** The same words, ignoring case, spacing and end punctuation. */
export function normalizeSupportMessage(message: string): string {
  return message
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s.!?,]+$/g, "")
    .trim();
}

export interface SupportRow {
  id: string;
  category: string;
  message: string;
  status: string;
  created_at: string;
}

/** The open (not solved) request this new one repeats, if any. */
export function findRepeat(
  existing: SupportRow[],
  category: string,
  message: string,
  now: Date = new Date(),
): SupportRow | null {
  const want = normalizeSupportMessage(message);
  const since = now.getTime() - SUPPORT_REPEAT_HOURS * 3_600_000;
  return (
    existing.find(
      (r) =>
        r.status !== "resolved" &&
        r.category === category &&
        new Date(r.created_at).getTime() >= since &&
        normalizeSupportMessage(r.message) === want,
    ) ?? null
  );
}

/** How many requests were created in the last 24 hours. */
export function recentSupportCount(
  existing: SupportRow[],
  now: Date = new Date(),
): number {
  const since = now.getTime() - 24 * 3_600_000;
  return existing.filter((r) => new Date(r.created_at).getTime() >= since).length;
}

export function supportCounts(rows: { status: string }[]): Record<SupportStatus, number> {
  const out: Record<SupportStatus, number> = { open: 0, in_progress: 0, resolved: 0 };
  for (const r of rows) {
    if (r.status === "in_progress") out.in_progress += 1;
    else if (r.status === "resolved") out.resolved += 1;
    else out.open += 1;
  }
  return out;
}

export interface GroupableSupport {
  id: string;
  user_id: string;
  category: string;
  message: string;
  status: string;
  created_at: string;
}

export type SupportGroup<T extends GroupableSupport> = T & {
  /** Every request in the group, newest first (the first is this one). */
  ids: string[];
  /** When each was sent, newest first. */
  sentAt: string[];
};

/**
 * Admin inbox: the same member sending the same words on the same topic with the same status
 * becomes one card ("sent 3 times"). The newest request leads the card; rows keep their order.
 */
export function groupSupport<T extends GroupableSupport>(rows: T[]): SupportGroup<T>[] {
  const out: SupportGroup<T>[] = [];
  const byKey = new Map<string, SupportGroup<T>>();
  const sorted = [...rows].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  for (const r of sorted) {
    const key = [
      r.user_id,
      r.category,
      r.status,
      normalizeSupportMessage(r.message),
    ].join("|");
    const hit = byKey.get(key);
    if (hit) {
      hit.ids.push(r.id);
      hit.sentAt.push(r.created_at);
    } else {
      const g = { ...r, ids: [r.id], sentAt: [r.created_at] };
      byKey.set(key, g);
      out.push(g);
    }
  }
  return out;
}
