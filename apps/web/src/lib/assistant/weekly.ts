import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import {
  addDays,
  cleanPlanItems,
  dayKey,
  mondayOf,
  notesBlock,
  planCandidates,
  planIntro,
  readWeeklyPlan,
  renderCampaign,
  weeklyPlanBody,
  weeklyPlanDue,
  zonedTime,
  type WeeklyFacts,
  type WeeklyPlan,
} from "@ck/core";
import { loadAttention, loadDashboard } from "@/lib/dashboard";
import { sendRaw } from "@/lib/email/send";
import { notifyUser } from "@/lib/events";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { loadInbox } from "./inbox";
import { loadNotes } from "./notes";
import { scheduledOverview, summaryRecipients } from "./scheduled";
import { loadAssistantSettings, ownersAndAdmins } from "./settings";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";
const PLAN_KEY = "assistant_weekly_plan";
const APP_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
).replace(/\/$/, "");
const assistantModel = () => process.env.ANTHROPIC_ASSISTANT_MODEL || "claude-sonnet-5-5";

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

const fullName = (p: { first_name: string | null; last_name: string | null }) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ") || "(no name)";
const whenShort = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: TZ,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** Everything the Monday plan is built from: last 7 days and what is open this week. */
export async function weeklyFacts(db: Db, now = new Date()): Promise<WeeklyFacts> {
  const today = dayKey(now, TZ);
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const weekEnd = zonedTime(addDays(mondayOf(today), 7), "00:00", TZ).toISOString();
  const month = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const [
    dash,
    att,
    { data: staff },
    { count: enquiries },
    { data: pastBooks },
    { count: newClients },
    { data: consultDone },
    { data: newLeads },
    { data: tasks },
    { data: upcoming },
    { data: setup },
    inbox,
    sched,
  ] = await Promise.all([
    loadDashboard(db, "7d", now),
    loadAttention(db, now),
    db.from("staff_roles").select("user_id").eq("active", true),
    db
      .from("crm_contacts")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since)
      .neq("source", "app"),
    db
      .from("bookings")
      .select("status")
      .gte("starts_at", since)
      .lte("starts_at", now.toISOString())
      .in("status", ["completed", "no_show"]),
    db
      .from("crm_contacts")
      .select("id", { count: "exact", head: true })
      .eq("stage", "client")
      .gte("stage_changed_at", since),
    db
      .from("crm_contacts")
      .select("first_name,last_name,stage_changed_at")
      .eq("stage", "consult_done")
      .order("stage_changed_at", { ascending: false })
      .limit(20),
    db
      .from("crm_contacts")
      .select("first_name,last_name")
      .eq("stage", "new")
      .neq("source", "app")
      .gte("created_at", new Date(now.getTime() - 21 * 86_400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(20),
    db
      .from("crm_tasks")
      .select("title,due_at,crm_contacts(first_name,last_name)")
      .is("done_at", null)
      .lte("due_at", weekEnd)
      .order("due_at")
      .limit(20),
    db
      .from("bookings")
      .select("starts_at,first_name,last_name,goal")
      .eq("status", "booked")
      .gte("starts_at", now.toISOString())
      .lt("starts_at", weekEnd)
      .order("starts_at")
      .limit(20),
    db
      .from("profiles")
      .select("user_id")
      .eq("onboarding_complete", false)
      .gte("created_at", month)
      .limit(1000),
    loadInbox(db).catch(() => []),
    scheduledOverview(db).catch(() => ({ emails: [], pushes: [] })),
  ]);
  const staffIds = new Set(
    ((staff ?? []) as { user_id: string }[]).map((s) => s.user_id),
  );
  const metric = (k: string) => dash.metrics.find((m) => m.key === k)?.total ?? 0;
  const books = (pastBooks ?? []) as { status: string }[];
  const trainedRing = dash.rings.find((r) => r.label === "Members who trained");
  type Person = { first_name: string | null; last_name: string | null };
  return {
    week: mondayOf(today),
    last: {
      signups: metric("signups"),
      finishedSetup: dash.funnel.find((f) => f.label === "Finished setup")?.value ?? 0,
      enquiries: enquiries ?? 0,
      consultsDone: books.filter((b) => b.status === "completed").length,
      noShows: books.filter((b) => b.status === "no_show").length,
      newClients: newClients ?? 0,
      workouts: metric("workouts"),
      trained: trainedRing ? `${trainedRing.value}%` : "0%",
    },
    consultDone: ((consultDone ?? []) as (Person & { stage_changed_at: string })[]).map(
      (c) => ({
        name: fullName(c),
        days: Math.max(
          0,
          Math.floor(
            (now.getTime() - new Date(c.stage_changed_at).getTime()) / 86_400_000,
          ),
        ),
      }),
    ),
    newLeads: ((newLeads ?? []) as Person[]).map(fullName),
    tasksDue: (
      (tasks ?? []) as unknown as { title: string; crm_contacts: Person | null }[]
    ).map((t) => ({
      name: t.crm_contacts ? fullName(t.crm_contacts) : "(lead)",
      title: t.title,
    })),
    consultsThisWeek: (
      (upcoming ?? []) as (Person & { starts_at: string; goal: string | null })[]
    ).map((b) => ({
      when: whenShort(b.starts_at),
      name: fullName(b),
      goal: (b.goal ?? "").slice(0, 160),
    })),
    quiet: att.risk,
    notFinished: ((setup ?? []) as { user_id: string }[]).filter(
      (p) => !staffIds.has(p.user_id),
    ).length,
    help: att.help,
    ready: inbox.filter((i) => i.state === "pending").length,
    pastDue: att.pastDue,
    scheduled: [
      ...sched.emails.map((e) => `${e.when}: email "${e.subject}"`),
      ...sched.pushes.map((p) => `${p.when}: push "${p.title}"`),
    ],
  };
}

const Plan = z.object({
  intro: z.string(),
  items: z.array(z.object({ title: z.string(), why: z.string(), ask: z.string() })),
});

const RULES = `You write the Monday plan for the owners of CK Fitness (Chardikala Fitness & Performance, a women's fitness studio and app in Surrey, BC; owners Kv and Chanveer).
You get last week's numbers, a list of suggested items and the owners' notes.
Return:
- intro: 2 or 3 short sentences about last week in plain, warm English (what went well, what to watch). Use only the numbers given. No hype, no exclamation marks.
- items: at most 7, most useful first, picked from the suggestions. You may reword each title (short, starts with a verb) and why (one sentence, uses the names and numbers given), and you may add one item only if the notes clearly call for it (for example a holiday closure or an event date this week). Keep each "ask" as given, or for an added item write one plain request the assistant can act on.
Never invent people, numbers or events. Never suggest selling anything in a push notification.`;

/** Builds this week's plan. The AI only rewords and orders; without it the plain version is used. */
export async function buildWeeklyPlan(
  db: Db,
  now = new Date(),
): Promise<{
  plan: WeeklyPlan;
  facts: WeeklyFacts;
}> {
  const facts = await weeklyFacts(db, now);
  const candidates = planCandidates(facts);
  let plan: WeeklyPlan = {
    week: facts.week,
    created_at: now.toISOString(),
    intro: planIntro(facts),
    items: candidates,
  };
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const notes = notesBlock(await loadNotes(db).catch(() => []));
      const client = new Anthropic({ maxRetries: 0, timeout: 25_000 });
      const res = await client.beta.messages.create({
        model: assistantModel(),
        max_tokens: 2000,
        system: `${RULES}\n\n${notes}`,
        messages: [
          {
            role: "user",
            content: `Today: ${dayKey(now, TZ)}\n\nFacts:\n${JSON.stringify(facts, null, 1)}\n\nSuggested items:\n${JSON.stringify(candidates, null, 1)}`,
          },
        ],
        output_config: { effort: "low", format: betaZodOutputFormat(Plan) },
      });
      if (res.stop_reason !== "refusal" && res.stop_reason !== "max_tokens") {
        const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
        const parsed = Plan.safeParse(JSON.parse(text));
        if (parsed.success) {
          const items = cleanPlanItems(parsed.data.items);
          if (items.length)
            plan = {
              ...plan,
              intro: parsed.data.intro.trim().slice(0, 1200) || plan.intro,
              items,
            };
        }
      }
    } catch (e) {
      console.error(
        "weekly plan",
        e instanceof Anthropic.APIError ? e.status : (e as Error).name,
      );
    }
  }
  await put(db, PLAN_KEY, plan);
  return { plan, facts };
}

/** This week's plan, if one was made this week. */
export async function currentWeeklyPlan(
  db: Db,
  now = new Date(),
): Promise<WeeklyPlan | null> {
  const plan = readWeeklyPlan(await get(db, PLAN_KEY));
  return plan && plan.week === mondayOf(dayKey(now, TZ)) ? plan : null;
}

/** Every 5 minutes (campaigns cron): on Mondays from the chosen hour, makes and sends the plan once. */
export async function runWeeklyPlan(db: Db, now = new Date()): Promise<boolean> {
  const s = await loadAssistantSettings(db);
  const today = dayKey(now, TZ);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const last = readWeeklyPlan(await get(db, PLAN_KEY));
  if (!weeklyPlanDue(s, last?.week ?? null, today, hour)) return false;
  // Claim the week first so two runs never both make it.
  await put(db, PLAN_KEY, {
    week: mondayOf(today),
    created_at: now.toISOString(),
    intro: "",
    items: [],
  });
  const { plan, facts } = await buildWeeklyPlan(db, now);
  for (const r of await summaryRecipients(db)) {
    const mail = renderCampaign(
      {
        subject: `Your CK plan for this week: ${plan.items.length} things`,
        preheader:
          "From the Admin assistant. Tap an item in the Assistant and it prepares it.",
        heading: "Your plan for this week",
        body: weeklyPlanBody(plan, facts),
        imageUrl: null,
        ctaLabel: "Open the Assistant",
        ctaUrl: "/admin?assistant=1",
      },
      { name: r.first_name ?? "" },
      {
        siteUrl: APP_URL,
        reason:
          "You get this because you are an owner or admin. Turn it off in Admin -> Settings -> Assistant.",
      },
    );
    await sendRaw({
      to: r.email,
      ...mail,
      idempotencyKey: `weekly-plan-${plan.week}-${r.email}`,
    });
  }
  // A phone alert too, to the same people as the other assistant alerts (unless alerts are off).
  if (s.alerts !== "off") {
    const to = (await ownersAndAdmins(db))
      .map((p) => p.id)
      .filter((id) => !s.alert_to.length || s.alert_to.includes(id));
    for (const id of to)
      await notifyUser(id, {
        kind: "assistant",
        title: "Your plan for this week is ready",
        body: plan.items
          .slice(0, 3)
          .map((i) => i.title)
          .join("; "),
        link: "/admin?assistant=1",
      });
  }
  return true;
}
