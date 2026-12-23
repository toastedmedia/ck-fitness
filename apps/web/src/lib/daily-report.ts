import "server-only";
import {
  ACTIVITY_KINDS,
  addDays,
  cleanReport,
  dayKey,
  dayLabel,
  hourIn,
  readReportReminder,
  readReports,
  renderCampaign,
  reportKey,
  reportReminderDue,
  reportReminderEmail,
  zonedTime,
  type DailyReport,
  type ReportReminder,
} from "@ck/core";
import { sendRaw } from "@/lib/email/send";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";
const REMINDER_KEY = "daily_report_reminder";
const APP_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
).replace(/\/$/, "");

async function put(db: Db, key: string, value: unknown) {
  const { error } = await db
    .from("app_settings")
    .upsert({ key, value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/** Reports from one day to another (both included), newest first. One settings row per day. */
export async function loadReports(
  db: Db,
  from: string,
  to: string,
): Promise<DailyReport[]> {
  const { data, error } = await db
    .from("app_settings")
    .select("key,value")
    .gte("key", reportKey(from))
    .lte("key", reportKey(to));
  if (error) throw new Error(error.message);
  return readReports((data ?? []) as { key: string; value: unknown }[]);
}

export async function saveReport(db: Db, r: DailyReport) {
  const { day, ...value } = cleanReport(r.day, r);
  await put(db, reportKey(day), value);
}

export async function loadReminder(db: Db): Promise<ReportReminder> {
  const { data, error } = await db
    .from("app_settings")
    .select("value")
    .eq("key", REMINDER_KEY)
    .maybeSingle();
  // Never guess on a failed read: the defaults would send a second email.
  if (error) throw new Error(error.message);
  return readReportReminder((data as { value: unknown } | null)?.value);
}
export const saveReminder = (db: Db, s: ReportReminder) => put(db, REMINDER_KEY, s);

/** What Admin already knows about that day, to fill in the first two numbers. */
export async function loggedThatDay(db: Db, day: string) {
  const from = zonedTime(day, "00:00", TZ).toISOString();
  const to = zonedTime(addDays(day, 1), "00:00", TZ).toISOString();
  const [calls, acts, consults] = await Promise.all([
    db
      .from("member_calls")
      .select("user_id")
      .gte("created_at", from)
      .lt("created_at", to)
      .limit(1000),
    db
      .from("crm_activities")
      .select("contact_id,crm_contacts(user_id)")
      .in(
        "kind",
        ACTIVITY_KINDS.map((k) => k.key).filter((k) => k !== "note"),
      )
      .not("created_by", "is", null)
      .gte("created_at", from)
      .lt("created_at", to)
      .limit(1000),
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed")
      .gte("starts_at", from)
      .lt("starts_at", to),
  ]);
  // A lead with an app account can be in both lists: count the person once.
  const people = new Set([
    ...((calls.data ?? []) as { user_id: string }[]).map((c) => c.user_id),
    ...(
      (acts.data ?? []) as unknown as {
        contact_id: string;
        crm_contacts: { user_id: string | null } | null;
      }[]
    ).map((a) => a.crm_contacts?.user_id ?? a.contact_id),
  ]);
  return { contacted: people.size, consults: consults.count ?? 0 };
}

/**
 * Every 5 minutes (campaigns cron): the 9 PM email asking for the day's report. Once a day, and not
 * at all when the report is already in.
 */
export async function runReportReminder(db: Db, now = new Date()): Promise<boolean> {
  const s = await loadReminder(db);
  const today = dayKey(now, TZ);
  if (!reportReminderDue(s, today, hourIn(now, TZ))) return false;
  if ((await loadReports(db, today, today)).length) return false;
  // Mark it sent first so two runs never both send it.
  await saveReminder(db, { ...s, last_sent: today });
  const mail = renderCampaign(
    reportReminderEmail(today, dayLabel(today)),
    {},
    {
      siteUrl: APP_URL,
      reason: "You get this because CK asked you for a daily report.",
    },
  );
  const sent = await sendRaw({
    to: s.to,
    ...mail,
    idempotencyKey: `daily-report-${today}-${s.to}`,
  });
  // Not accepted: let the next run try again tonight.
  if (!sent) await saveReminder(db, s);
  return sent;
}
