import "server-only";
import { nextCheckIn, renderCampaign, type CheckInRepeat } from "@ck/core";
import { sendRaw } from "@/lib/email/send";
import { signUnsubscribe } from "@/lib/email/token";
import { notifyUser } from "@/lib/events";
import { createAdminSupabase } from "@/lib/supabase/admin";

const SITE = () =>
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com";

interface Row {
  id: string;
  user_id: string;
  channel: "push" | "email" | "both";
  subject: string;
  message: string;
  local_time: string;
  repeat: CheckInRepeat;
  weekday: number | null;
  timezone: string;
  next_at: string;
  sends: number;
}

/**
 * Sends the check-ins Ask Coach scheduled that are due. Each one is claimed first (moved to its next
 * time, or switched off if it was a one-off) so a retry never sends it twice. Never throws.
 */
export async function sendDueCheckIns(now = new Date()) {
  const db = createAdminSupabase();
  const { data, error } = await db
    .from("coach_checkins")
    .select(
      "id,user_id,channel,subject,message,local_time,repeat,weekday,timezone,next_at,sends",
    )
    .eq("active", true)
    .lte("next_at", now.toISOString())
    .order("next_at")
    .limit(300);
  if (error) return { sent: 0, error: error.message };
  let sent = 0;
  for (const c of (data ?? []) as Row[]) {
    // Late by more than 6 hours (an outage): skip this one rather than wake her at night.
    const late = now.getTime() - Date.parse(c.next_at) > 6 * 3600_000;
    const next =
      c.repeat === "once"
        ? null
        : nextCheckIn({
            repeat: c.repeat,
            time: c.local_time,
            tz: c.timezone,
            after: now,
            weekday: c.weekday,
          });
    const { data: claimed } = await db
      .from("coach_checkins")
      .update({
        next_at: next?.toISOString() ?? null,
        active: Boolean(next),
        ...(late ? {} : { sends: c.sends + 1, last_sent_at: now.toISOString() }),
      })
      .eq("id", c.id)
      .eq("next_at", c.next_at)
      .select("id");
    if (!claimed?.length || late) continue;

    const link = "/home?coach=1";
    if (c.channel !== "email")
      await notifyUser(c.user_id, {
        kind: "coach",
        title: "Your CK Coach",
        body: c.message.slice(0, 300),
        link,
      });
    if (c.channel !== "push") {
      const [{ data: p }, { data: prefs }] = await Promise.all([
        db
          .from("profiles")
          .select("email,first_name")
          .eq("user_id", c.user_id)
          .maybeSingle(),
        db
          .from("notification_preferences")
          .select("email")
          .eq("user_id", c.user_id)
          .maybeSingle(),
      ]);
      if (p?.email && prefs?.email !== false) {
        const unsubscribeUrl = `${SITE()}/api/email/unsubscribe?t=${encodeURIComponent(signUnsubscribe(c.user_id))}`;
        const mail = renderCampaign(
          {
            subject: c.subject,
            preheader: c.message.slice(0, 90),
            heading: "A check-in from Coach",
            body: c.message,
            imageUrl: null,
            ctaLabel: "Reply to Coach",
            ctaUrl: `${SITE()}${link}`,
          },
          { name: p.first_name ?? undefined },
          {
            siteUrl: SITE(),
            unsubscribeUrl,
            reason:
              "You asked Ask Coach in the Chardikala Fitness app to check in with you. You can stop it in Ask Coach at any time.",
          },
        );
        await sendRaw({
          to: p.email,
          ...mail,
          unsubscribeUrl,
          idempotencyKey: `coach-checkin-${c.id}-${c.next_at}`,
        });
      }
    }
    sent++;
  }
  return { sent };
}
