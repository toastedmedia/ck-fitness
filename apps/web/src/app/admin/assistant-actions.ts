"use server";

import { OPS, audit, requireStaff } from "@/lib/admin";
import { applyChange } from "@/lib/assistant/changes";
import { verifyChange, verifyProposal } from "@/lib/assistant/proposal";
import { schedulePush, whenText } from "@/lib/assistant/scheduled";
import { processCampaign, startCampaign, type CampaignRow } from "@/lib/email/campaign";
import { emailConfigured } from "@/lib/email/send";
import { broadcastPush, pushTargets } from "@/lib/push-broadcast";

/** Sends a push the assistant prepared, exactly as shown, after the owner tapped Send. */
export async function sendAssistantPush(
  token: string,
): Promise<{ ok: boolean; text: string }> {
  const { supabase, user, db } = await requireStaff(OPS);
  const p = verifyProposal(token, user.id);
  if (!p)
    return {
      ok: false,
      text: "This push has expired (prepared more than an hour ago). Ask the assistant again.",
    };
  if (p.at) {
    if (new Date(p.at).getTime() < Date.now() + 60_000)
      return {
        ok: false,
        text: "That time has passed. Ask the assistant for a new time.",
      };
    try {
      const item = await schedulePush(db, p, p.at);
      await audit(supabase, user.id, "assistant.push_schedule", item.id, {
        title: p.title,
        at: p.at,
        audience: p.audience,
      });
    } catch (e) {
      return { ok: false, text: (e as Error).message };
    }
    return {
      ok: true,
      text: `Scheduled for ${whenText(p.at)}. Ask the assistant "what's scheduled?" to see or cancel it.`,
    };
  }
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
  await audit(supabase, user.id, "announcement.send", p.audience, {
    title: p.title,
    body: p.body,
    link: p.link,
    tag: p.tag_id,
    app_only: p.app_only,
    recipients: targets.length,
    phones: r.phones,
    browsers: r.browsers,
    via: "assistant",
  });
  return {
    ok: true,
    text: `Sent to ${targets.length} people: ${r.phones} phones and ${r.browsers} browsers got it as a push; everyone sees it in the app's bell.`,
  };
}

/** A push sent only to the person pressing the button, to see it on their own phone first. */
export async function testAssistantPush(
  token: string,
): Promise<{ ok: boolean; text: string }> {
  const { user, db } = await requireStaff(OPS);
  const p = verifyProposal(token, user.id);
  if (!p) return { ok: false, text: "This push has expired. Ask the assistant again." };
  const r = await broadcastPush(
    db,
    [user.id],
    { title: p.title, body: p.body, link: p.link ?? undefined },
    { inApp: false },
  );
  return {
    ok: r.phones + r.browsers > 0,
    text:
      r.phones + r.browsers > 0
        ? "Sent to your phone only."
        : "Your phone is not set up for notifications (sign in on the app and allow notifications).",
  };
}

/** Starts sending an email draft the assistant saved, after the owner tapped Send now. */
export async function sendAssistantEmail(
  id: string,
): Promise<{ ok: boolean; text: string }> {
  const { supabase, user, db } = await requireStaff(OPS);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, text: "Unknown draft." };
  const { data } = await db
    .from("email_campaigns")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  const c = data as CampaignRow | null;
  if (!c) return { ok: false, text: "That draft was deleted." };
  if (c.status !== "draft")
    return { ok: false, text: "This email has already been sent." };
  if (!emailConfigured()) return { ok: false, text: "Email sending is not set up." };
  await db.from("email_campaigns").update({ scheduled_for: null }).eq("id", id);
  const n = await startCampaign(db, c);
  await audit(supabase, user.id, "campaign.send", id, {
    recipients: n,
    via: "assistant",
  });
  if (n > 0) await processCampaign(db, id, 180);
  return {
    ok: true,
    text:
      n > 0
        ? `Sending to ${n} people. Big lists finish over the next minutes; results are on the campaign page.`
        : "Nobody matched when it started, so nothing was sent.",
  };
}

/** Plans an email draft the assistant saved for the time the owner asked, after the tap. */
export async function scheduleAssistantEmail(
  id: string,
  at: string,
): Promise<{ ok: boolean; text: string }> {
  const { supabase, user, db } = await requireStaff(OPS);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, text: "Unknown draft." };
  const t = new Date(at).getTime();
  if (Number.isNaN(t) || t < Date.now() + 60_000 || t > Date.now() + 61 * 86_400_000)
    return { ok: false, text: "That time has passed. Ask the assistant for a new time." };
  if (!emailConfigured()) return { ok: false, text: "Email sending is not set up." };
  const { data } = await db
    .from("email_campaigns")
    .update({ scheduled_for: new Date(t).toISOString() })
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (!data?.length)
    return { ok: false, text: "This email was deleted or already sent." };
  await audit(supabase, user.id, "campaign.schedule", id, { at, via: "assistant" });
  return {
    ok: true,
    text: `Scheduled for ${whenText(new Date(t).toISOString())}. It shows under Campaigns -> Scheduled, where you can take it off the schedule.`,
  };
}

/** Makes a change the assistant prepared (tags, stages, a training, notes...), after the tap. */
export async function applyAssistantChange(
  token: string,
): Promise<{ ok: boolean; text: string }> {
  const { supabase, user, db } = await requireStaff(OPS);
  const c = verifyChange(token, user.id);
  if (!c)
    return {
      ok: false,
      text: "This change has expired (prepared more than an hour ago). Ask the assistant again.",
    };
  try {
    const text = await applyChange(db, c.action, user.id);
    await audit(supabase, user.id, `assistant.${c.action.type}`, "assistant", {
      summary: c.summary,
      action: c.action,
    });
    return { ok: true, text };
  } catch (e) {
    return { ok: false, text: `That did not work: ${(e as Error).message}` };
  }
}
