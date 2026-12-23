import "server-only";
import {
  RESULT_FILTERS,
  matchesResult,
  type ResultFilter,
  canAccess,
  dailyAllowance,
  leadEmailable,
  parseDailyPlan,
  renderCampaign,
  resolveMembership,
  sendingProblem,
  trackLinks,
  type AccessLevel,
  type Campaign,
  personName,
} from "@ck/core";
import { signUnsubscribe } from "@/lib/email/token";
import { enrollLeads, LEAD_EMAIL_REASON, leadUnsubscribeUrl } from "@/lib/automations";
import { readAll } from "@/lib/leads";
import { deliver } from "@/lib/email/deliver";
import { mailingAddress } from "@/lib/email/mailing";
import { emailConfigured } from "@/lib/email/send";
import { clickUrl, openUrl, personalJoinLink } from "@/lib/email/tracking";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
export interface Audience {
  /** "leads" = CRM contacts (Admin -> Leads) chosen by tag and stage; default = app members. */
  kind?: "members" | "leads";
  /** Leads: has ANY of these tags (empty = every lead). */
  lead_tags?: string[];
  /** Leads: leave out anyone with one of these tags. */
  lead_exclude?: string[];
  /** Leads: only these stages (empty = all). */
  lead_stages?: string[];
  tag_id?: string;
  plan?: "all" | "free" | "member";
  /** Leads: only those who have ("yes") or have not ("no") created an app account. */
  lead_joined?: "yes" | "no";
  /** Leads: a follow-up to the people of an earlier email who match a results filter. */
  from_campaign?: string;
  from_filter?: string;
  /** Leads: the automation each person starts when this email reaches them. */
  follow_up?: string;
  /** Leads: how many to send on each sending day, e.g. [30, 100]. Missing = all at once. */
  daily_plan?: number[];
  /** Training announcement: the training it is about (Admin -> training -> Emails). */
  training?: string;
  /** Announcement only to the people given that training one at a time. */
  given_only?: boolean;
  /**
   * Which permission the email relies on: "news" = members who keep "New trainings and content"
   * on (most members); "offers" (default for older emails) = only members who turned on Offers and news.
   */
  consent?: "news" | "offers";
  /** Only people who can open this training (free, their plan, or given to them). */
  has_training?: string;
  /** Only people who can NOT open this training. */
  lacks_training?: string;
  /**
   * "done" = finished the sign-up questions; "not_done" = signed up and confirmed their email but
   * never finished the questions (people who never confirmed cannot sign in, so they are left out:
   * they get the confirmation email again instead).
   */
  setup?: "done" | "not_done";
}

/** True when the email relies on the "New trainings and content" switch rather than Offers and news. */
export const usesNewsConsent = (a: Audience) =>
  Boolean(a.training) || a.consent === "news";
export interface CampaignRow {
  id: string;
  name: string;
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  image_path: string | null;
  cta_label: string;
  cta_url: string;
  audience: Audience;
  status: "draft" | "sending" | "sent" | "cancelled";
  total: number;
  sent: number;
  failed: number;
  created_at: string;
  sent_at: string | null;
  paused_at?: string | null;
  paused_reason?: string | null;
  resumed_at?: string | null;
}

const FROM = () =>
  process.env.EMAIL_FROM ?? "Chardikala Fitness <no-reply@chardikalafitness.com>";
const REPLY_TO = () => process.env.EMAIL_REPLY_TO ?? "support@chardikalafitness.com";
export const siteBase = () =>
  (process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com").replace(
    /\/$/,
    "",
  );
export const imageUrlOf = (path: string | null) =>
  path && process.env.NEXT_PUBLIC_SUPABASE_URL
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/program-thumbnails/${path}`
    : null;
export const toCampaign = (r: CampaignRow): Campaign => ({
  subject: r.subject,
  preheader: r.preheader,
  heading: r.heading,
  body: r.body,
  imageUrl: imageUrlOf(r.image_path),
  ctaLabel: r.cta_label,
  ctaUrl: r.cta_url,
});

/**
 * Marketing: only members who turned on Offers and news AND email. A training announcement
 * (audience.training) instead needs Email and "New trainings and content" on, and only members who
 * signed up and accepted the terms themselves (imported people are never emailed). Then the filters.
 */
export async function audienceUserIds(db: Db, a: Audience): Promise<string[]> {
  const { data: prefs } = await db
    .from("notification_preferences")
    .select("user_id")
    .eq(usesNewsConsent(a) ? "new_content" : "marketing", true)
    .eq("email", true)
    .limit(50000);
  let ids = ((prefs ?? []) as { user_id: string }[]).map((p) => p.user_id);
  if (a.training && a.given_only) {
    const { data: g } = await db
      .from("program_grants")
      .select("user_id")
      .eq("program_id", a.training)
      .limit(50000);
    const given = new Set(((g ?? []) as { user_id: string }[]).map((x) => x.user_id));
    ids = ids.filter((i) => given.has(i));
  }
  if (a.tag_id) {
    const { data: tm } = await db
      .from("member_tag_map")
      .select("user_id")
      .eq("tag_id", a.tag_id)
      .limit(50000);
    const tagged = new Set(((tm ?? []) as { user_id: string }[]).map((x) => x.user_id));
    ids = ids.filter((i) => tagged.has(i));
  }
  const trainingId = a.has_training || a.lacks_training;
  if (trainingId && ids.length) {
    const { data: prog } = await db
      .from("programs")
      .select("*")
      .eq("id", trainingId)
      .maybeSingle();
    if (!prog) ids = [];
    else {
      const [{ data: ms }, { data: gs }] = await Promise.all([
        db
          .from("memberships")
          .select("user_id,entitlement,status,period_end,cancel_at_period_end")
          .limit(50000),
        db
          .from("program_grants")
          .select("user_id")
          .eq("program_id", trainingId)
          .limit(50000),
      ]);
      const ent = new Map(
        (
          (ms ?? []) as {
            user_id: string;
            entitlement: string;
            status: string;
            period_end: string | null;
            cancel_at_period_end: boolean;
          }[]
        ).map((m) => [m.user_id, resolveMembership(m).entitlement]),
      );
      const given = new Set(((gs ?? []) as { user_id: string }[]).map((g) => g.user_id));
      const opens = (uid: string) =>
        canAccess(
          {
            entitlement: ent.get(uid) ?? "free",
            staffRoles: [],
            programGrants: given.has(uid) ? [trainingId] : [],
          },
          prog.access_level as AccessLevel,
          trainingId,
          prog.members_included !== false,
        );
      ids = ids.filter((i) => (a.has_training ? opens(i) : !opens(i)));
    }
  }
  if (a.plan === "free" || a.plan === "member") {
    const { data: ms } = await db
      .from("memberships")
      .select("user_id,entitlement,status,period_end,cancel_at_period_end")
      .limit(50000);
    const paid = new Set(
      (
        (ms ?? []) as {
          user_id: string;
          entitlement: string;
          status: string;
          period_end: string | null;
          cancel_at_period_end: boolean;
        }[]
      )
        .filter((m) => resolveMembership(m).entitlement !== "free")
        .map((m) => m.user_id),
    );
    ids = ids.filter((i) => (a.plan === "member" ? paid.has(i) : !paid.has(i)));
  }
  // Must have an email address (and, with the Setup filter, the right setup state).
  const withEmail: string[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await db
      .from("profiles")
      .select("user_id,email,terms_accepted_at,onboarding_complete")
      .in("user_id", ids.slice(i, i + 500));
    for (const p of (data ?? []) as {
      user_id: string;
      email: string | null;
      terms_accepted_at: string | null;
      onboarding_complete: boolean;
    }[]) {
      if (a.setup === "done" && !p.onboarding_complete) continue;
      if (a.setup === "not_done" && p.onboarding_complete) continue;
      if (p.email && (!usesNewsConsent(a) || p.terms_accepted_at))
        withEmail.push(p.user_id);
    }
  }
  if (a.setup !== "not_done" || !withEmail.length) return withEmail;
  const { confirmed } = await emailConfirmation(db);
  return withEmail.filter((id) => confirmed.has(id));
}

/** Which accounts confirmed their email address (from Supabase Auth, 1000 at a time). */
export async function emailConfirmation(
  db: Db,
): Promise<{ confirmed: Set<string>; unconfirmed: Map<string, string> }> {
  const confirmed = new Set<string>();
  const unconfirmed = new Map<string, string>();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) break;
    const users = data?.users ?? [];
    for (const u of users) {
      if (u.email_confirmed_at) confirmed.add(u.id);
      else if (u.email) unconfirmed.set(u.id, u.email);
    }
    if (users.length < 1000) break;
  }
  return { confirmed, unconfirmed };
}

/**
 * People who signed up but never confirmed their email (so they cannot sign in or finish setup),
 * optionally narrowed by plan and tag. Only accounts that accepted the terms themselves.
 */
export async function unconfirmedSignups(
  db: Db,
  a: Audience,
): Promise<{ id: string; email: string }[]> {
  const { unconfirmed } = await emailConfirmation(db);
  if (!unconfirmed.size) return [];
  let ids = [...unconfirmed.keys()];
  if (a.tag_id) {
    const { data: tm } = await db
      .from("member_tag_map")
      .select("user_id")
      .eq("tag_id", a.tag_id)
      .limit(50000);
    const tagged = new Set(((tm ?? []) as { user_id: string }[]).map((x) => x.user_id));
    ids = ids.filter((i) => tagged.has(i));
  }
  const out: { id: string; email: string }[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await db
      .from("profiles")
      .select("user_id,terms_accepted_at,onboarding_complete")
      .in("user_id", ids.slice(i, i + 500));
    for (const p of (data ?? []) as {
      user_id: string;
      terms_accepted_at: string | null;
      onboarding_complete: boolean;
    }[])
      if (p.terms_accepted_at && !p.onboarding_complete)
        out.push({ id: p.user_id, email: unconfirmed.get(p.user_id)! });
  }
  return out;
}

export const isLeadAudience = (a: Audience | null | undefined) => a?.kind === "leads";

interface LeadPick {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  stage: string;
  user_id: string | null;
  email_consent_at: string | null;
  implied_consent_until: string | null;
  unsubscribed_at: string | null;
}

/** Emails of everyone who has an app account. */
export async function joinedEmails(db: Db): Promise<Set<string>> {
  const { rows } = await readAll<{ email: string | null }>((x, y) =>
    db.from("profiles").select("email").order("user_id").range(x, y),
  );
  return new Set(rows.map((r) => (r.email ?? "").toLowerCase()).filter(Boolean));
}

export const hasJoined = (
  c: { user_id: string | null; email: string | null },
  emails: Set<string>,
) => Boolean(c.user_id) || emails.has((c.email ?? "").toLowerCase());

/**
 * Leads an email may go to: chosen tags/stages, minus excluded tags, and only people we may email
 * (permission recorded, not unsubscribed; linked app members who turned email or offers off are left out).
 */
export async function audienceLeads(db: Db, a: Audience): Promise<LeadPick[]> {
  const { rows } = await readAll<LeadPick>((x, y) =>
    db
      .from("crm_contacts")
      .select(
        "id,first_name,last_name,email,stage,user_id,email_consent_at,implied_consent_until,unsubscribed_at",
      )
      .not("email", "is", null)
      .order("id")
      .range(x, y),
  );
  const tagSet = async (ids: string[]) => {
    if (!ids.length) return null;
    const { rows: m } = await readAll<{ contact_id: string }>((x, y) =>
      db
        .from("crm_contact_tags")
        .select("contact_id")
        .in("tag_id", ids)
        .order("contact_id")
        .range(x, y),
    );
    return new Set(m.map((r) => r.contact_id));
  };
  // A follow-up: only the people of the earlier email who match the chosen result (e.g. didn't open).
  let fromSet: Set<string> | null = null;
  if (a.from_campaign) {
    const { campaignResults } = await import("@/lib/email/results");
    const rs = await campaignResults(db, a.from_campaign);
    const f = (
      RESULT_FILTERS.some((x) => x.key === a.from_filter) ? a.from_filter : "all"
    ) as ResultFilter;
    fromSet = new Set(rs.filter((r) => matchesResult(r, f)).map((r) => r.contactId));
  }
  const want = await tagSet(a.lead_tags ?? []);
  const skip = await tagSet(a.lead_exclude ?? []);
  const stages = a.lead_stages ?? [];
  const now = new Date();
  const joined = a.lead_joined ? await joinedEmails(db) : null;
  let list = rows.filter(
    (c) =>
      leadEmailable(c, now) &&
      (!joined || hasJoined(c, joined) === (a.lead_joined === "yes")) &&
      (!fromSet || fromSet.has(c.id)) &&
      (!want || want.has(c.id)) &&
      (!skip || !skip.has(c.id)) &&
      (!stages.length || stages.includes(c.stage)),
  );
  const members = list.map((c) => c.user_id).filter(Boolean) as string[];
  if (members.length) {
    const off = new Set<string>();
    for (let i = 0; i < members.length; i += 500) {
      const { data } = await db
        .from("notification_preferences")
        .select("user_id,email,marketing")
        .in("user_id", members.slice(i, i + 500));
      for (const p of (data ?? []) as {
        user_id: string;
        email: boolean;
        marketing: boolean;
      }[])
        if (!p.email || !p.marketing) off.add(p.user_id);
    }
    list = list.filter((c) => !c.user_id || !off.has(c.user_id));
  }
  return list;
}

/** Snapshots the audience into the send list and marks the campaign as sending. */
export async function startCampaign(db: Db, c: CampaignRow): Promise<number> {
  if (isLeadAudience(c.audience)) {
    const leads = await audienceLeads(db, c.audience);
    for (let i = 0; i < leads.length; i += 500)
      await db.from("crm_campaign_sends").upsert(
        leads
          .slice(i, i + 500)
          .map((l) => ({ campaign_id: c.id, contact_id: l.id, status: "pending" })),
        { onConflict: "campaign_id,contact_id", ignoreDuplicates: true },
      );
    await db
      .from("email_campaigns")
      .update({
        status: leads.length ? "sending" : "sent",
        total: leads.length,
        sent_at: leads.length ? null : new Date().toISOString(),
      })
      .eq("id", c.id);
    return leads.length;
  }
  const ids = await audienceUserIds(db, c.audience);
  for (let i = 0; i < ids.length; i += 500)
    await db.from("email_campaign_sends").upsert(
      ids
        .slice(i, i + 500)
        .map((user_id) => ({ campaign_id: c.id, user_id, status: "pending" })),
      { onConflict: "campaign_id,user_id", ignoreDuplicates: true },
    );
  await db
    .from("email_campaigns")
    .update({
      status: ids.length ? "sending" : "sent",
      total: ids.length,
      sent_at: ids.length ? null : new Date().toISOString(),
    })
    .eq("id", c.id);
  return ids.length;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends up to `limit` pending emails for one campaign (in batches of 90). Safe to call again and again. */
export async function processCampaign(
  db: Db,
  id: string,
  limit = 270,
): Promise<{ sent: number; left: number }> {
  if (!emailConfigured()) return { sent: 0, left: -1 };
  const { data: row } = await db
    .from("email_campaigns")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  const c = row as CampaignRow | null;
  if (!c || c.status !== "sending") return { sent: 0, left: 0 };
  if (isLeadAudience(c.audience)) return processLeadCampaign(db, c, limit);
  const campaign = toCampaign(c);
  const address = await mailingAddress(db);
  let done = 0;
  while (done < limit) {
    const { data: pend } = await db
      .from("email_campaign_sends")
      .select("user_id")
      .eq("campaign_id", id)
      .eq("status", "pending")
      .limit(90);
    const ids = ((pend ?? []) as { user_id: string }[]).map((p) => p.user_id);
    if (!ids.length) break;
    const { data: profs } = await db
      .from("profiles")
      .select("user_id,email,first_name,onboarding_complete")
      .in("user_id", ids);
    const all = (profs ?? []) as {
      user_id: string;
      email: string | null;
      first_name: string | null;
      onboarding_complete: boolean;
    }[];
    // A "finish your setup" email is not sent to someone who finished it after the list was made.
    const finished =
      c.audience?.setup === "not_done"
        ? all.filter((p) => p.onboarding_complete).map((p) => p.user_id)
        : [];
    if (finished.length) {
      await db
        .from("email_campaign_sends")
        .update({ status: "skipped", error: "Finished setup before the email went out" })
        .eq("campaign_id", id)
        .in("user_id", finished);
      continue;
    }
    const byId = new Map(all.map((p) => [p.user_id, p]));
    const messages = ids.flatMap((uid) => {
      const p = byId.get(uid);
      if (!p?.email) return [];
      const training = usesNewsConsent(c.audience ?? {});
      const unsub = `${siteBase()}/api/email/unsubscribe?c=${training ? "content" : "marketing"}&t=${encodeURIComponent(signUnsubscribe(uid))}`;
      const e = renderCampaign(
        {
          ...campaign,
          ctaUrl: personalJoinLink(siteBase(), campaign.ctaUrl, {
            kind: "member",
            id: uid,
          }),
        },
        { name: p.first_name ?? undefined, email: p.email ?? undefined },
        {
          siteUrl: siteBase(),
          unsubscribeUrl: unsub,
          mailingAddress: address,
          reason: training
            ? "You are getting this because you get news about trainings and the app."
            : undefined,
        },
      );
      return [
        {
          id: uid,
          msg: {
            from: FROM(),
            to: [p.email],
            reply_to: REPLY_TO(),
            subject: e.subject,
            html: e.html,
            text: e.text,
            headers: {
              "List-Unsubscribe": `<${unsub}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          },
        },
      ];
    });
    const result = await deliver(`campaign/${id}`, messages);
    const now = new Date().toISOString();
    for (const uid of ids) {
      const ok = result.sent.has(uid);
      const has = messages.some((m) => m.id === uid);
      const rejected = result.rejected.get(uid);
      // Neither sent nor refused: it stays in the queue for the next run.
      if (has && !ok && !rejected) continue;
      await db
        .from("email_campaign_sends")
        .update({
          status: ok ? "sent" : "failed",
          error: ok ? null : (rejected ?? "No email address"),
          sent_at: ok ? now : null,
        })
        .eq("campaign_id", id)
        .eq("user_id", uid);
      done++;
    }
    if (result.retry) {
      console.warn("campaign waiting", result.retry);
      break;
    }
    await sleep(600);
  }
  const count = async (status: string) =>
    (
      await db
        .from("email_campaign_sends")
        .select("*", { count: "exact", head: true })
        .eq("campaign_id", id)
        .eq("status", status)
    ).count ?? 0;
  const [sent, failed, left] = await Promise.all([
    count("sent"),
    count("failed"),
    count("pending"),
  ]);
  await db
    .from("email_campaigns")
    .update({
      sent,
      failed,
      ...(left === 0 ? { status: "sent", sent_at: new Date().toISOString() } : {}),
    })
    .eq("id", id);
  return { sent: done, left };
}

/** Names and emails of who an audience reaches (for the "See who" list), first 300. */
export async function audiencePeople(
  db: Db,
  a: Audience,
): Promise<{ total: number; people: { name: string; email: string }[] }> {
  if (isLeadAudience(a)) {
    const leads = await audienceLeads(db, a);
    return {
      total: leads.length,
      people: leads
        .slice(0, 300)
        .map((l) => ({
          name: personName(l) || "(no name)",
          email: l.email ?? "",
        }))
        .sort((x, y) => x.name.localeCompare(y.name)),
    };
  }
  const ids = await audienceUserIds(db, a);
  const people: { name: string; email: string }[] = [];
  for (let i = 0; i < Math.min(ids.length, 300); i += 300) {
    const { data } = await db
      .from("profiles")
      .select("first_name,last_name,email")
      .in("user_id", ids.slice(i, i + 300));
    for (const p of (data ?? []) as {
      first_name: string | null;
      last_name: string | null;
      email: string | null;
    }[])
      people.push({
        name: personName(p) || "(no name)",
        email: p.email ?? "",
      });
  }
  people.sort((x, y) => x.name.localeCompare(y.name));
  return { total: ids.length, people };
}

/** Stops a leads campaign by itself when too many emails bounce or are marked as spam. */
async function pauseIfNeeded(db: Db, c: CampaignRow): Promise<boolean> {
  const since = c.resumed_at ?? "1970-01-01T00:00:00Z";
  const count = async (column: "sent_at" | "bounced_at" | "complained_at") =>
    (
      await db
        .from("crm_campaign_sends")
        .select("*", { count: "exact", head: true })
        .eq("campaign_id", c.id)
        .gte("sent_at", since)
        .not(column, "is", null)
    ).count ?? 0;
  const [sent, bounced, complained] = await Promise.all([
    count("sent_at"),
    count("bounced_at"),
    count("complained_at"),
  ]);
  const problem = sendingProblem({ sent, bounced, complained });
  if (!problem) return false;
  await db
    .from("email_campaigns")
    .update({ paused_at: new Date().toISOString(), paused_reason: problem })
    .eq("id", c.id);
  return true;
}

/** How many a leads campaign with a daily plan may send right now. */
export async function allowanceNow(db: Db, c: CampaignRow): Promise<number | null> {
  const plan = parseDailyPlan(c.audience?.daily_plan);
  if (!plan) return null;
  const { rows } = await readAll<{ sent_at: string }>((x, y) =>
    db
      .from("crm_campaign_sends")
      .select("sent_at")
      .eq("campaign_id", c.id)
      .eq("status", "sent")
      .order("contact_id")
      .range(x, y),
  );
  return dailyAllowance(
    plan,
    rows.map((r) => r.sent_at),
    new Date(),
  );
}

/**
 * Sends up to `limit` pending emails of a leads campaign (batches of 90), inside its daily plan and
 * never while paused. Logs each on the lead.
 */
async function processLeadCampaign(
  db: Db,
  c: CampaignRow,
  limit: number,
): Promise<{ sent: number; left: number }> {
  const campaign = toCampaign(c);
  const stopped = Boolean(c.paused_at) || (await pauseIfNeeded(db, c));
  const allowance = stopped ? 0 : await allowanceNow(db, c);
  const most = allowance === null ? limit : Math.min(limit, allowance);
  const address = most > 0 ? await mailingAddress(db) : "";
  const wanted = c.audience?.lead_joined;
  let done = 0;
  while (done < most) {
    const { data: pend } = await db
      .from("crm_campaign_sends")
      .select("contact_id")
      .eq("campaign_id", c.id)
      .eq("status", "pending")
      .order("contact_id")
      .limit(Math.min(90, most - done));
    const ids = ((pend ?? []) as { contact_id: string }[]).map((p) => p.contact_id);
    if (!ids.length) break;
    const { data: people } = await db
      .from("crm_contacts")
      .select(
        "id,first_name,email,user_id,email_consent_at,implied_consent_until,unsubscribed_at",
      )
      .in("id", ids);
    const byId = new Map(
      (
        (people ?? []) as (Parameters<typeof leadEmailable>[0] & {
          id: string;
          first_name: string;
          user_id: string | null;
        })[]
      ).map((p) => [p.id, p]),
    );
    const joined = wanted ? await joinedEmails(db) : null;
    const now = new Date();
    const skipped = new Map<string, string>();
    const messages = ids.flatMap((id) => {
      const p = byId.get(id);
      // Permission and "joined" are checked again at send time (things change between days).
      if (!p || !leadEmailable(p, now)) {
        skipped.set(id, "No permission or unsubscribed");
        return [];
      }
      if (joined && hasJoined(p, joined) !== (wanted === "yes")) {
        skipped.set(id, wanted === "no" ? "Already joined" : "Has not joined");
        return [];
      }
      const unsub = leadUnsubscribeUrl(id);
      const e = renderCampaign(
        {
          ...campaign,
          ctaUrl: personalJoinLink(siteBase(), campaign.ctaUrl, { kind: "lead", id }),
        },
        { name: p.first_name || undefined, email: p.email || undefined },
        {
          siteUrl: siteBase(),
          unsubscribeUrl: unsub,
          reason: LEAD_EMAIL_REASON,
          mailingAddress: address,
        },
      );
      const tracked = trackLinks(e.html, e.text, (url) =>
        clickUrl(siteBase(), c.id, id, url),
      );
      const pixel = `<img src="${openUrl(siteBase(), c.id, id).replace(/&/g, "&amp;")}" width="1" height="1" alt="" />`;
      return [
        {
          id,
          msg: {
            from: FROM(),
            to: [p.email!],
            reply_to: REPLY_TO(),
            subject: e.subject,
            html: tracked.html.replace("</body>", `${pixel}</body>`),
            text: tracked.text,
            headers: {
              "List-Unsubscribe": `<${unsub}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          },
        },
      ];
    });
    const result = await deliver(`lead/${c.id}`, messages);
    const at = new Date().toISOString();
    let saveFailed = false;
    for (const id of ids) {
      const ok = result.sent.has(id);
      const why = result.rejected.get(id) ?? skipped.get(id);
      const row = ok
        ? { status: "sent", error: null, sent_at: at, message_id: result.sent.get(id) }
        : why
          ? { status: skipped.has(id) ? "skipped" : "failed", error: why }
          : // Neither sent nor refused: it stays in the queue for the next run.
            { error: result.retry };
      const { error } = await db
        .from("crm_campaign_sends")
        .update(row)
        .eq("campaign_id", c.id)
        .eq("contact_id", id);
      if (error) saveFailed = true;
      // People who were skipped do not use up today's number.
      if (ok || result.rejected.has(id)) done++;
    }
    if (result.sent.size && c.audience?.follow_up)
      await enrollLeads(db, c.audience.follow_up, [...result.sent.keys()]);
    if (result.sent.size)
      await db.from("crm_activities").insert(
        [...result.sent.keys()].map((contact_id) => ({
          contact_id,
          kind: "sent",
          body: `Email sent (campaign "${c.name}"): ${c.subject}`,
        })),
      );
    // If the result cannot be saved, stop: carrying on could email the same people again.
    if (result.retry || saveFailed) break;
    await sleep(600);
  }
  const count = async (status: string) =>
    (
      await db
        .from("crm_campaign_sends")
        .select("*", { count: "exact", head: true })
        .eq("campaign_id", c.id)
        .eq("status", status)
    ).count ?? 0;
  const [sent, failed, left] = await Promise.all([
    count("sent"),
    count("failed"),
    count("pending"),
  ]);
  await db
    .from("email_campaigns")
    .update({
      sent,
      failed,
      ...(left === 0 ? { status: "sent", sent_at: new Date().toISOString() } : {}),
    })
    .eq("id", c.id);
  return { sent: done, left };
}
