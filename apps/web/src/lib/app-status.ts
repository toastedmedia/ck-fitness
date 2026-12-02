import "server-only";
import { createAdminSupabase } from "@/lib/supabase/admin";

export interface AppStatus {
  push_state: string | null;
  health_state: string | null;
  push_asks: number;
  push_asked_at: string | null;
  health_asks: number;
  health_asked_at: string | null;
}

/** Name of the activity event used when database change 0043 is not applied. */
export const STATUS_EVENT = "app_status";

type EventRow = {
  user_id: string | null;
  properties: { push?: string; health?: string; asked?: string } | null;
  created_at: string;
};

const empty = (): AppStatus => ({
  push_state: null,
  health_state: null,
  push_asks: 0,
  push_asked_at: null,
  health_asks: 0,
  health_asked_at: null,
});

/** Builds each member's status from her "app_status" activity events (oldest first). */
export function statusFromEvents(rows: EventRow[]): Map<string, AppStatus> {
  const out = new Map<string, AppStatus>();
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const r of sorted) {
    if (!r.user_id) continue;
    const s = out.get(r.user_id) ?? empty();
    const p = r.properties ?? {};
    if (p.push) s.push_state = p.push;
    if (p.health) s.health_state = p.health;
    if (p.asked === "push") {
      s.push_asks++;
      s.push_asked_at = r.created_at;
    }
    if (p.asked === "health") {
      s.health_asks++;
      s.health_asked_at = r.created_at;
    }
    out.set(r.user_id, s);
  }
  return out;
}

/**
 * What her phone last reported (null before it ever did). Reads the member_app_status table
 * (database change 0043) and, while that is not applied, her activity events instead.
 */
export async function loadAppStatus(userId: string): Promise<AppStatus | null> {
  try {
    const db = createAdminSupabase();
    const { data, error } = await db
      .from("member_app_status")
      .select(
        "push_state,health_state,push_asks,push_asked_at,health_asks,health_asked_at",
      )
      .eq("user_id", userId)
      .maybeSingle();
    if (!error) return (data as AppStatus | null) ?? null;
    const { data: ev } = await db
      .from("analytics_events")
      .select("user_id,properties,created_at")
      .eq("user_id", userId)
      .eq("event_name", STATUS_EVENT)
      .order("created_at", { ascending: false })
      .limit(300);
    return statusFromEvents((ev ?? []) as EventRow[]).get(userId) ?? null;
  } catch {
    return null;
  }
}

/** Every member's status, for Admin -> Automatic pushes. */
export async function loadAllAppStatus(): Promise<
  (AppStatus & { user_id: string; updated_at: string | null })[]
> {
  const db = createAdminSupabase();
  const { data, error } = await db
    .from("member_app_status")
    .select(
      "user_id,push_state,health_state,push_asks,push_asked_at,health_asks,health_asked_at,updated_at",
    );
  if (!error)
    return (data ?? []) as (AppStatus & { user_id: string; updated_at: string | null })[];
  const rows: EventRow[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data: ev } = await db
      .from("analytics_events")
      .select("user_id,properties,created_at")
      .eq("event_name", STATUS_EVENT)
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    rows.push(...((ev ?? []) as EventRow[]));
    if (!ev || ev.length < 1000) break;
  }
  return [...statusFromEvents(rows)].map(([user_id, s]) => ({
    user_id,
    ...s,
    updated_at: null,
  }));
}
