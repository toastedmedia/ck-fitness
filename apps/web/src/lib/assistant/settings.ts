import "server-only";
import { planAlerts, readAssistantSettings, type AssistantSettings } from "@ck/core";
import { notifyUser } from "@/lib/events";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const KEY = "assistant_settings";
const BACKLOG = "assistant_alert_backlog";
const TZ = "America/Vancouver";

async function get(db: Db, key: string): Promise<unknown> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  return (data as { value: unknown } | null)?.value ?? null;
}
async function put(db: Db, key: string, value: unknown) {
  const { error } = await db
    .from("app_settings")
    .upsert({ key, value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

export async function loadAssistantSettings(db: Db): Promise<AssistantSettings> {
  return readAssistantSettings(await get(db, KEY));
}
export async function saveAssistantSettings(db: Db, s: AssistantSettings) {
  await put(db, KEY, readAssistantSettings(s));
}

/** Active owners and admins (with name and email), the only people who may get assistant alerts. */
export async function ownersAndAdmins(db: Db) {
  const { data } = await db
    .from("staff_roles")
    .select("user_id")
    .eq("active", true)
    .in("role", ["owner", "admin"]);
  const ids = [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  if (!ids.length) return [];
  const { data: people } = await db
    .from("profiles")
    .select("user_id,first_name,last_name,email")
    .in("user_id", ids);
  return (
    (people ?? []) as {
      user_id: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
    }[]
  ).map((p) => ({
    id: p.user_id,
    name: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "(no name)",
    email: p.email,
  }));
}

/**
 * Alerts owners/admins that replies are ready, following the settings: who, one each or combined,
 * and quiet hours (held, then one combined alert after). Call with no titles to flush what waited.
 */
export async function sendAlerts(
  db: Db,
  titles: string[],
  now = new Date(),
): Promise<number> {
  const s = await loadAssistantSettings(db);
  const raw = (await get(db, BACKLOG)) as { count?: number } | null;
  const backlog = Number(raw?.count) || 0;
  if (!titles.length && !backlog) return 0;
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const plan = planAlerts(s, titles, hour, backlog);
  if (plan.backlog !== backlog) await put(db, BACKLOG, { count: plan.backlog });
  if (!plan.notices.length) return 0;
  const allowed = await ownersAndAdmins(db);
  // Only owners/admins ever; the chosen list narrows it (someone removed from staff drops out).
  const to = allowed
    .map((p) => p.id)
    .filter((id) => !s.alert_to.length || s.alert_to.includes(id));
  for (const id of to)
    for (const n of plan.notices)
      await notifyUser(id, {
        kind: "assistant",
        title: n.title,
        body: n.body,
        link: "/admin?assistant=1",
      });
  return plan.notices.length * to.length;
}
