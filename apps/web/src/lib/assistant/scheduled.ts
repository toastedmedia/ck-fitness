import "server-only";
import { randomUUID } from "node:crypto";
import {
  dayKey,
  duePushes,
  readSummarySetting,
  renderCampaign,
  summaryBody,
  summaryDue,
  type PushProposal,
  type ScheduledPush,
  personName,
  nameCase,
} from "@ck/core";
import { loadHotLeads } from "@/lib/hot-leads";
import { loadAttention } from "@/lib/dashboard";
import { sendRaw } from "@/lib/email/send";
import { broadcastPush, pushTargets } from "@/lib/push-broadcast";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";
const PUSH_KEY = "scheduled_pushes";
export const SUMMARY_KEY = "assistant_daily_summary";
const APP_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
).replace(/\/$/, "");

export const whenText = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

async function getSetting(db: Db, key: string): Promise<unknown> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  return (data as { value: unknown } | null)?.value ?? null;
}
async function setSetting(db: Db, key: string, value: unknown) {
  const { error } = await db
    .from("app_settings")
    .upsert({ key, value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

/** Pushes waiting for their time, soonest first. */
export async function listScheduledPushes(db: Db): Promise<ScheduledPush[]> {
  return duePushes(await getSetting(db, PUSH_KEY), new Date(0)).rest;
}

export async function schedulePush(
  db: Db,
  p: PushProposal,
  at: string,
): Promise<ScheduledPush> {
  const item: ScheduledPush = {
    id: randomUUID().slice(0, 8),
    at,
    title: p.title,
    body: p.body,
    link: p.link,
    audience: p.audience,
    tag_id: p.tag_id,
    app_only: p.app_only,
    actor: p.actor,
    created_at: new Date().toISOString(),
  };
  const list = await listScheduledPushes(db);
  if (list.length >= 30)
    throw new Error("30 pushes are already waiting. Cancel some first.");
  await setSetting(db, PUSH_KEY, [...list, item]);
  return item;
}

export async function cancelScheduledPush(
  db: Db,
  id: string,
): Promise<ScheduledPush | null> {
  const list = await listScheduledPushes(db);
  const found = list.find((p) => p.id === id) ?? null;
  if (found)
    await setSetting(
      db,
      PUSH_KEY,
      list.filter((p) => p.id !== id),
    );
  return found;
}

/** Every 5 minutes (campaigns cron): sends pushes whose time has come. */
export async function runDuePushes(db: Db, now = new Date()): Promise<number> {
  const { due, rest } = duePushes(await getSetting(db, PUSH_KEY), now);
  if (!due.length) return 0;
  // Take them off the list first, so a slow send is never repeated by the next run.
  await setSetting(db, PUSH_KEY, rest);
  for (const p of due) {
    // More than 6 hours late (site down): drop it rather than wake people at night.
    if (now.getTime() - new Date(p.at).getTime() > 6 * 3_600_000) continue;
    const targets = await pushTargets(db, {
      audience: p.audience,
      tagId: p.tag_id,
      appOnly: p.app_only,
    });
    const r = await broadcastPush(db, targets, {
      title: p.title,
      body: p.body,
      link: p.link ?? undefined,
    });
    await db.from("admin_audit_log").insert({
      actor_id: p.actor,
      action: "announcement.send",
      target: p.audience,
      details: {
        title: p.title,
        body: p.body,
        link: p.link,
        recipients: targets.length,
        phones: r.phones,
        browsers: r.browsers,
        via: "assistant",
        scheduled_for: p.at,
      },
    });
  }
  return due.length;
}

/** Scheduled emails (drafts with a send time) plus scheduled pushes, in plain words. */
export async function scheduledOverview(db: Db) {
  const [pushes, { data: emails }] = await Promise.all([
    listScheduledPushes(db),
    db
      .from("email_campaigns")
      .select("id,name,subject,scheduled_for")
      .eq("status", "draft")
      .not("scheduled_for", "is", null)
      .order("scheduled_for")
      .limit(20),
  ]);
  return {
    pushes: pushes.map((p) => ({
      id: p.id,
      when: whenText(p.at),
      title: p.title,
      body: p.body,
      audience: p.audience,
    })),
    emails: (
      (emails ?? []) as {
        id: string;
        name: string;
        subject: string;
        scheduled_for: string;
      }[]
    ).map((e) => ({
      id: e.id,
      when: whenText(e.scheduled_for),
      name: e.name,
      subject: e.subject,
    })),
  };
}

// ---------------------------------------------------------------- daily summary

export async function readSummary(db: Db) {
  return readSummarySetting(await getSetting(db, SUMMARY_KEY));
}
export async function saveSummary(db: Db, on: boolean, hour: number) {
  const s = await readSummary(db);
  await setSetting(db, SUMMARY_KEY, {
    ...s,
    on,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : s.hour,
  });
}
export async function setSummaryOn(db: Db, on: boolean) {
  const s = await readSummary(db);
  await setSetting(db, SUMMARY_KEY, { ...s, on });
}

/** Facts for the last 24 hours. Shared by the email and the assistant. */
export async function summaryFacts(db: Db, now = new Date()) {
  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const [
    { data: staff },
    { data: signups },
    { data: leads },
    { data: starts },
    att,
    sched,
    hot,
  ] = await Promise.all([
    db.from("staff_roles").select("user_id").eq("active", true),
    db
      .from("profiles")
      .select("user_id,onboarding_complete")
      .gte("created_at", since)
      .limit(1000),
    db
      .from("crm_contacts")
      .select("first_name,last_name,source,user_id")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("memberships")
      .select("user_id")
      .gte("started_at", since)
      .in("status", ["active", "trialing"])
      .limit(200),
    loadAttention(db, now),
    scheduledOverview(db),
    loadHotLeads(db, now).catch(() => null),
  ]);
  const staffIds = new Set(
    ((staff ?? []) as { user_id: string }[]).map((s) => s.user_id),
  );
  const people = (
    (signups ?? []) as { user_id: string; onboarding_complete: boolean }[]
  ).filter((p) => !staffIds.has(p.user_id));
  const timeOnly = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-CA", {
      timeZone: TZ,
      hour: "numeric",
      minute: "2-digit",
    });
  return {
    day: dayKey(now, TZ),
    signups: people.length,
    finishedSetup: people.filter((p) => p.onboarding_complete).length,
    notFinished: people.filter((p) => !p.onboarding_complete).length,
    // App sign-ups also become leads (source App sign-up); list the enquiries from elsewhere.
    leads: ((leads ?? []) as { first_name: string; last_name: string; source: string }[])
      .filter((l) => l.source !== "app")
      .map((l) => ({
        name: personName(l) || "(no name)",
        source: l.source,
      })),
    help: att.help,
    consults: att.bookings.map(
      (b) => `${timeOnly(b.starts_at)} ${nameCase(b.first_name)}`,
    ),
    membersStarted: ((starts ?? []) as { user_id: string }[]).filter(
      (s) => !staffIds.has(s.user_id),
    ).length,
    pastDue: att.pastDue,
    atRisk: att.risk,
    unhelpful: att.unhelpful,
    bounced: att.bounced,
    hot: (hot?.people ?? []).map((p) => p.name),
    scheduled: [
      ...sched.emails.map((e) => `${e.when}: email "${e.subject}"`),
      ...sched.pushes.map((p) => `${p.when}: push "${p.title}"`),
    ],
  };
}

/** Owners and admins with an email address. */
export async function summaryRecipients(db: Db) {
  const { data: roles } = await db
    .from("staff_roles")
    .select("user_id")
    .eq("active", true)
    .in("role", ["owner", "admin"]);
  const ids = [
    ...new Set(((roles ?? []) as { user_id: string }[]).map((r) => r.user_id)),
  ];
  if (!ids.length) return [];
  const { data } = await db
    .from("profiles")
    .select("email,first_name")
    .in("user_id", ids);
  return ((data ?? []) as { email: string | null; first_name: string | null }[]).filter(
    (p): p is { email: string; first_name: string | null } => Boolean(p.email),
  );
}

/** Every 5 minutes (campaigns cron): the morning summary to owners and admins, once a day. */
export async function runDailySummary(db: Db, now = new Date()): Promise<number> {
  const s = await readSummary(db);
  const today = dayKey(now, TZ);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  if (!summaryDue(s, today, hour)) return 0;
  // Mark it sent first so two runs never both send it.
  await setSetting(db, SUMMARY_KEY, { ...s, last_sent: today });
  const facts = await summaryFacts(db, now);
  let sent = 0;
  for (const r of await summaryRecipients(db)) {
    const mail = renderCampaign(
      {
        subject: `CK today: ${facts.signups} sign-ups, ${facts.leads.length} enquiries, ${facts.help} help requests`,
        preheader: "Your morning summary from the Admin assistant.",
        heading: "Your morning summary",
        body: summaryBody(facts),
        imageUrl: null,
        ctaLabel: "Open the Admin",
        ctaUrl: "/admin",
      },
      { name: r.first_name ?? "" },
      {
        siteUrl: APP_URL,
        reason:
          "You get this because you are an owner or admin. Ask the Admin assistant to turn the morning summary off.",
      },
    );
    if (
      await sendRaw({
        to: r.email,
        ...mail,
        idempotencyKey: `summary-${today}-${r.email}`,
      })
    )
      sent++;
  }
  return sent;
}
