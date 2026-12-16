"use server";

import { OPS, audit, requireStaff } from "@/lib/admin";
import { verifyProposal } from "@/lib/assistant/proposal";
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
