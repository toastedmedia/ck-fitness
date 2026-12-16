import "server-only";
import { renderCampaign, stageLabel, type ChangeAction } from "@ck/core";
import { notifyUser } from "@/lib/events";
import { sendMemberEmail, sendRaw } from "@/lib/email/send";
import { logActivity, setStage, tagContacts, untagContacts } from "@/lib/leads";
import { addTag, ensureTag, removeTag } from "@/lib/member-tags";
import { grantAccess } from "@/lib/members";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { setAutoDraft } from "./inbox";
import { addNote, loadNotes, removeNote } from "./notes";
import {
  cancelScheduledPush,
  listScheduledPushes,
  setSummaryOn,
  whenText,
} from "./scheduled";

type Db = ReturnType<typeof createAdminSupabase>;

const fullName = (p: {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
}) => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "(no name)";
const list = (names: string[]) =>
  names.length <= 4
    ? names.join(", ")
    : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;

async function memberNames(db: Db, ids: string[]) {
  const { data } = await db
    .from("profiles")
    .select("user_id,first_name,last_name,email")
    .in("user_id", ids);
  return (data ?? []) as {
    user_id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  }[];
}
async function leadNames(db: Db, ids: string[]) {
  const { data } = await db
    .from("crm_contacts")
    .select("id,first_name,last_name,email")
    .in("id", ids);
  return (data ?? []) as {
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
  }[];
}

/**
 * Checks the change against the database (people exist, training exists, scheduled item exists) and
 * writes the plain-English line the card shows. Returns the reason when it cannot be done.
 */
export async function describeChange(
  db: Db,
  a: ChangeAction,
): Promise<{ ok: true; summary: string; count: number } | { ok: false; why: string }> {
  switch (a.type) {
    case "member_tag_add":
    case "member_tag_remove": {
      const people = await memberNames(db, a.user_ids);
      if (!people.length) return { ok: false, why: "None of those members exist." };
      const verb =
        a.type === "member_tag_add"
          ? `Add the tag "${a.tag}" to`
          : `Remove the tag "${a.tag}" from`;
      return {
        ok: true,
        summary: `${verb} ${list(people.map(fullName))}`,
        count: people.length,
      };
    }
    case "lead_tag_add":
    case "lead_tag_remove": {
      const people = await leadNames(db, a.contact_ids);
      if (!people.length) return { ok: false, why: "None of those leads exist." };
      const verb =
        a.type === "lead_tag_add"
          ? `Add the tag "${a.tag}" to the leads`
          : `Remove the tag "${a.tag}" from the leads`;
      return {
        ok: true,
        summary: `${verb} ${list(people.map(fullName))}`,
        count: people.length,
      };
    }
    case "lead_stage": {
      const people = await leadNames(db, a.contact_ids);
      if (!people.length) return { ok: false, why: "None of those leads exist." };
      return {
        ok: true,
        summary: `Move ${list(people.map(fullName))} to ${stageLabel(a.stage)}${a.note ? ` (note: ${a.note})` : ""}`,
        count: people.length,
      };
    }
    case "give_training": {
      const [{ data: prog }, people] = await Promise.all([
        db.from("programs").select("title").eq("id", a.program_id).maybeSingle(),
        memberNames(db, a.user_ids),
      ]);
      if (!prog) return { ok: false, why: "That training does not exist." };
      if (!people.length) return { ok: false, why: "None of those members exist." };
      return {
        ok: true,
        summary: `Give "${(prog as { title: string }).title}" (this training only) to ${list(people.map(fullName))}. They get its welcome email if one is switched on.`,
        count: people.length,
      };
    }
    case "lead_note":
    case "lead_follow_up": {
      const [lead] = await leadNames(db, [a.contact_id]);
      if (!lead) return { ok: false, why: "That lead does not exist." };
      return {
        ok: true,
        summary:
          a.type === "lead_note"
            ? `Add a note to ${fullName(lead)}: "${a.text.slice(0, 200)}"`
            : `Add a follow-up for ${fullName(lead)}: "${a.title}", due ${a.due}`,
        count: 1,
      };
    }
    case "cancel_scheduled_push": {
      const p = (await listScheduledPushes(db)).find((x) => x.id === a.id);
      if (!p) return { ok: false, why: "No scheduled push with that id." };
      return {
        ok: true,
        summary: `Cancel the push "${p.title}" planned for ${whenText(p.at)}`,
        count: 1,
      };
    }
    case "cancel_scheduled_email": {
      const { data } = await db
        .from("email_campaigns")
        .select("subject,scheduled_for,status")
        .eq("id", a.id)
        .maybeSingle();
      const c = data as {
        subject: string;
        scheduled_for: string | null;
        status: string;
      } | null;
      if (!c || c.status !== "draft" || !c.scheduled_for)
        return { ok: false, why: "No scheduled email with that id." };
      return {
        ok: true,
        summary: `Take the email "${c.subject}" off its schedule (${whenText(c.scheduled_for)}). It stays as a draft.`,
        count: 1,
      };
    }
    case "daily_summary":
      return {
        ok: true,
        summary: a.on
          ? "Turn ON the morning summary email to owners and admins (about 7 AM)"
          : "Turn OFF the morning summary email",
        count: 1,
      };
    case "support_reply": {
      const { data } = await db
        .from("support_requests")
        .select("id,user_id,message")
        .in("id", a.request_ids);
      const rows = (data ?? []) as { id: string; user_id: string; message: string }[];
      if (!rows.length) return { ok: false, why: "Those help requests do not exist." };
      const [p] = await memberNames(db, [rows[0].user_id]);
      const status = { open: "open", in_progress: "in progress", resolved: "solved" }[
        a.status
      ];
      return {
        ok: true,
        summary: `Reply to ${p ? fullName(p) : "the member"} ("${rows[0].message.slice(0, 80)}") and mark it ${status}: "${a.reply}". She gets it in the app (bell + push) and an email saying CK replied.`,
        count: 1,
      };
    }
    case "member_message": {
      const people = await memberNames(db, a.user_ids);
      if (!people.length) return { ok: false, why: "None of those members exist." };
      return {
        ok: true,
        summary: `Send "${a.text}" to ${list(people.map(fullName))} as "A message from your CK coach" (app bell + push to their phone).`,
        count: people.length,
      };
    }
    case "email_person": {
      const who = await emailTarget(db, a.to, a.id);
      if (!who.ok) return who;
      return {
        ok: true,
        summary: `Email ${who.name} <${who.email}>, subject "${a.subject}": ${a.body.slice(0, 300)}${a.body.length > 300 ? "..." : ""}`,
        count: 1,
      };
    }
    case "auto_drafts":
      return {
        ok: true,
        summary: a.on
          ? "Turn ON ready-made replies: new enquiries and help requests get a reply drafted for you to send"
          : "Turn OFF ready-made replies",
        count: 1,
      };
    case "note_add":
      return { ok: true, summary: `Remember: "${a.text}"`, count: 1 };
    case "note_remove": {
      const n = (await loadNotes(db)).find((x) => x.id === a.id);
      if (!n) return { ok: false, why: "No note with that id." };
      return { ok: true, summary: `Forget the note: "${n.text}"`, count: 1 };
    }
  }
}

const APP_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
).replace(/\/$/, "");

/** Who a one-to-one email goes to; refuses unsubscribed leads. */
async function emailTarget(
  db: Db,
  to: "member" | "lead",
  id: string,
): Promise<
  { ok: true; name: string; first: string; email: string } | { ok: false; why: string }
> {
  if (to === "member") {
    const { data } = await db
      .from("profiles")
      .select("first_name,last_name,email")
      .eq("user_id", id)
      .maybeSingle();
    const p = data as {
      first_name: string | null;
      last_name: string | null;
      email: string | null;
    } | null;
    if (!p?.email) return { ok: false, why: "That member has no email address." };
    return { ok: true, name: fullName(p), first: p.first_name ?? "", email: p.email };
  }
  const { data } = await db
    .from("crm_contacts")
    .select("first_name,last_name,email,unsubscribed_at")
    .eq("id", id)
    .maybeSingle();
  const l = data as {
    first_name: string;
    last_name: string;
    email: string | null;
    unsubscribed_at: string | null;
  } | null;
  if (!l?.email) return { ok: false, why: "That lead has no email address." };
  if (l.unsubscribed_at)
    return {
      ok: false,
      why: "That lead unsubscribed from emails. Call or WhatsApp instead.",
    };
  return { ok: true, name: fullName(l), first: l.first_name ?? "", email: l.email };
}

/** Does the change after the owner tapped Apply. Returns what happened, in plain words. */
export async function applyChange(
  db: Db,
  a: ChangeAction,
  actor: string,
): Promise<string> {
  switch (a.type) {
    case "member_tag_add":
    case "member_tag_remove": {
      const tagId = await ensureTag(db, a.tag, actor);
      if (!tagId) throw new Error("That tag name is empty.");
      if (a.type === "member_tag_add") await addTag(db, tagId, a.user_ids);
      else await removeTag(db, tagId, a.user_ids);
      return `Done: tag "${a.tag}" ${a.type === "member_tag_add" ? "added to" : "removed from"} ${a.user_ids.length} members.`;
    }
    case "lead_tag_add":
    case "lead_tag_remove": {
      const tagId = await ensureTag(db, a.tag, actor);
      if (!tagId) throw new Error("That tag name is empty.");
      if (a.type === "lead_tag_add") await tagContacts(db, tagId, a.contact_ids);
      else await untagContacts(db, tagId, a.contact_ids);
      for (const id of a.contact_ids)
        await logActivity(
          db,
          id,
          "note",
          `${a.type === "lead_tag_add" ? "Tag added" : "Tag removed"}: ${a.tag} (by the Admin assistant)`,
          actor,
        );
      return `Done: tag "${a.tag}" ${a.type === "lead_tag_add" ? "added to" : "removed from"} ${a.contact_ids.length} leads${a.type === "lead_tag_add" ? " (matching automations start on their own)" : ""}.`;
    }
    case "lead_stage": {
      let moved = 0;
      for (const id of a.contact_ids)
        if (
          await setStage(
            db,
            id,
            a.stage,
            actor,
            a.note ?? `Moved to ${stageLabel(a.stage)} by the Admin assistant`,
          )
        )
          moved++;
      return `Done: ${moved} leads are now at ${stageLabel(a.stage)}.`;
    }
    case "give_training": {
      let opened = 0;
      let already = 0;
      for (const id of a.user_ids) {
        const r = await grantAccess(db, id, a.program_id, { by: actor });
        if (r.access === "granted") opened++;
        else already++;
      }
      return `Done: training opened for ${opened} people${already ? ` (${already} could already open it)` : ""}.`;
    }
    case "lead_note":
      await logActivity(db, a.contact_id, "note", a.text, actor);
      return "Done: note saved on the lead.";
    case "lead_follow_up": {
      const { error } = await db.from("crm_tasks").insert({
        contact_id: a.contact_id,
        title: a.title,
        due_at: `${a.due}T17:00:00Z`,
        created_by: actor,
        assigned_to: actor,
      });
      if (error) throw new Error(error.message);
      return `Done: follow-up added, due ${a.due}.`;
    }
    case "cancel_scheduled_push":
      return (await cancelScheduledPush(db, a.id))
        ? "Done: that push will not go out."
        : "It was already sent or cancelled.";
    case "cancel_scheduled_email": {
      const { data } = await db
        .from("email_campaigns")
        .update({ scheduled_for: null })
        .eq("id", a.id)
        .eq("status", "draft")
        .select("id");
      return data?.length
        ? "Done: the email is off the schedule and stays as a draft."
        : "It has already started sending.";
    }
    case "daily_summary":
      await setSummaryOn(db, a.on);
      return a.on
        ? "Done: the morning summary is on."
        : "Done: the morning summary is off.";
    case "support_reply": {
      const { data } = await db
        .from("support_requests")
        .update({
          status: a.status,
          staff_reply: a.reply,
          replied_at: new Date().toISOString(),
          replied_by: actor,
        })
        .in("id", a.request_ids)
        .select("user_id");
      const uid = (data as { user_id: string }[] | null)?.[0]?.user_id;
      if (!uid) throw new Error("Those help requests were not found.");
      await notifyUser(uid, {
        kind: "support",
        title: "CK replied to your message",
        body: a.reply.slice(0, 120),
        link: "/accountability/help",
      });
      await sendMemberEmail(uid, "support_replied");
      return "Done: reply sent. She sees it under Talk to a real person.";
    }
    case "member_message": {
      for (const id of a.user_ids)
        await notifyUser(id, {
          kind: "coach",
          title: "A message from your CK coach",
          body: a.text,
          link: "/notifications",
        });
      return `Done: message sent to ${a.user_ids.length} ${a.user_ids.length === 1 ? "member" : "members"}.`;
    }
    case "email_person": {
      const who = await emailTarget(db, a.to, a.id);
      if (!who.ok) throw new Error(who.why);
      const mail = renderCampaign(
        {
          subject: a.subject,
          preheader: "",
          heading: "",
          body: a.body,
          imageUrl: null,
          ctaLabel: "",
          ctaUrl: "",
        },
        { name: who.first, email: who.email },
        {
          siteUrl: APP_URL,
          reason:
            a.to === "lead"
              ? "You are getting this because you contacted Chardikala Fitness."
              : "You are getting this because you have a Chardikala Fitness account.",
        },
      );
      if (!(await sendRaw({ to: who.email, ...mail })))
        throw new Error("The email could not be sent (email service).");
      if (a.to === "lead")
        await logActivity(db, a.id, "email", `Email "${a.subject}": ${a.body}`, actor);
      return `Done: email sent to ${who.email}.`;
    }
    case "auto_drafts":
      await setAutoDraft(db, a.on);
      return a.on
        ? "Done: ready-made replies are on."
        : "Done: ready-made replies are off.";
    case "note_add": {
      const n = await addNote(db, a.text, actor);
      return `Done: I will remember that (note ${n.id}).`;
    }
    case "note_remove":
      return (await removeNote(db, a.id))
        ? "Done: note forgotten."
        : "That note was already gone.";
  }
}
