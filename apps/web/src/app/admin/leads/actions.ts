"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ACTIVITY_KINDS,
  BOOKING_TZ,
  CRM_SOURCES,
  CRM_STAGES,
  cleanEmail,
  impliedUntil,
  isStage,
  normalizePhone,
  addDays,
  clientMembership,
  clientSummary,
  consultToComplete,
  dayKey,
  zonedTime,
} from "@ck/core";
import { OPS, audit, requireStaff } from "@/lib/admin";
import { sendMemberEmail } from "@/lib/email/send";
import { syncBookingEvent, type EventBooking } from "@/lib/google-calendar";
import { createMember, grantAccess } from "@/lib/members";
import {
  CRM_ROLES,
  logActivity,
  setStage,
  tagContacts,
  untagContacts,
  upsertContact,
} from "@/lib/leads";
import { ensureTag } from "@/lib/member-tags";

const staff = () => requireStaff([...CRM_ROLES]);
const str = (f: FormData, k: string, max = 500) =>
  String(f.get(k) ?? "")
    .trim()
    .slice(0, max);
const back = (f: FormData, fallback: string) => {
  const b = str(f, "back", 600);
  return /^\/admin\/(leads|calendar)(\/|\?|$)/.test(b) ? b : fallback;
};
/** Adds a query flag to an address that may already have a query. */
const withQ = (url: string, q: string) => `${url}${url.includes("?") ? "&" : "?"}${q}`;
/** Where a lead action returns: the popup on the Leads board, or the full lead page. */
const leadBack = (f: FormData | undefined, id: string) =>
  f ? back(f, `/admin/leads/${id}`) : `/admin/leads/${id}`;

export async function createContact(formData: FormData): Promise<void> {
  const { db, user, supabase } = await staff();
  const rawEmail = str(formData, "email", 200);
  const email = rawEmail ? cleanEmail(rawEmail) : null;
  if (rawEmail && !email) redirect("/admin/leads?error=email");
  const first = str(formData, "first_name", 80);
  if (!first && !email) redirect("/admin/leads?error=name");
  const source = str(formData, "source", 40);
  const c = await upsertContact(db, {
    email,
    first_name: first,
    last_name: str(formData, "last_name", 80),
    phone: normalizePhone(str(formData, "phone", 40)) ?? "",
    goal: str(formData, "goal", 1000),
    source: CRM_SOURCES.some((s) => s.key === source) ? source : "other",
    created_by: user.id,
  });
  if (!c) redirect("/admin/leads?error=save");
  const note = str(formData, "note", 4000);
  if (note) await logActivity(db, c.id, "note", note, user.id);
  const permission = str(formData, "permission", 20);
  if (email && ["express", "enquiry", "customer"].includes(permission)) {
    const now = new Date().toISOString();
    await db
      .from("crm_contacts")
      .update(
        permission === "express"
          ? {
              email_consent_at: now,
              consent_note: "Agreed to get our emails (added by the team)",
            }
          : {
              implied_consent_until: impliedUntil(
                now,
                permission === "customer" ? "customer" : "enquiry",
              ),
              consent_note:
                permission === "customer"
                  ? "Client of the studio"
                  : "Asked about our services",
            },
      )
      .eq("id", c.id);
  }
  await audit(supabase, user.id, "crm.contact_create", c.id);
  redirect(`/admin/leads?lead=${c.id}&saved=1`);
}

export async function updateContact(id: string, formData: FormData): Promise<void> {
  const { db, user } = await staff();
  const rawEmail = str(formData, "email", 200);
  const email = rawEmail ? cleanEmail(rawEmail) : null;
  if (rawEmail && !email) redirect(withQ(leadBack(formData, id), "error=email"));
  const source = str(formData, "source", 40);
  const { error } = await db
    .from("crm_contacts")
    .update({
      first_name: str(formData, "first_name", 80),
      last_name: str(formData, "last_name", 80),
      email,
      phone:
        normalizePhone(str(formData, "phone", 40)) || str(formData, "phone", 40) || null,
      goal: str(formData, "goal", 1000) || null,
      ...(CRM_SOURCES.some((s) => s.key === source) ? { source } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error)
    redirect(
      withQ(
        leadBack(formData, id),
        `error=${error.code === "23505" ? "duplicate" : "save"}`,
      ),
    );
  await logActivity(db, id, "edit", "Details updated", user.id);
  redirect(withQ(leadBack(formData, id), "saved=1"));
}

export async function changeStage(id: string, formData: FormData): Promise<void> {
  const { db, user } = await staff();
  const stage = str(formData, "stage", 40);
  if (isStage(stage)) await setStage(db, id, stage, user.id);
  revalidatePath("/admin/leads");
  redirect(back(formData, `/admin/leads/${id}`));
}

export async function addContactTag(id: string, formData: FormData): Promise<void> {
  const { db, user } = await staff();
  const tagId = await ensureTag(db, str(formData, "tag", 60), user.id);
  if (tagId)
    await db
      .from("crm_contact_tags")
      .upsert(
        { contact_id: id, tag_id: tagId },
        { onConflict: "contact_id,tag_id", ignoreDuplicates: true },
      );
  redirect(leadBack(formData, id));
}

export async function removeContactTag(
  id: string,
  tagId: string,
  formData?: FormData,
): Promise<void> {
  const { db } = await staff();
  await untagContacts(db, tagId, [id]);
  redirect(leadBack(formData, id));
}

export async function addActivity(id: string, formData: FormData): Promise<void> {
  const { db, user } = await staff();
  const body = str(formData, "body", 4000);
  const kind = str(formData, "kind", 20);
  if (body)
    await logActivity(
      db,
      id,
      ACTIVITY_KINDS.some((k) => k.key === kind) ? kind : "note",
      body,
      user.id,
    );
  // Contacting a new lead moves it to Contacted.
  if (body && kind !== "note") {
    const { data } = await db
      .from("crm_contacts")
      .select("stage")
      .eq("id", id)
      .maybeSingle();
    if (data?.stage === "new") await setStage(db, id, "contacted", user.id);
  }
  redirect(leadBack(formData, id));
}

export async function deleteActivity(
  id: string,
  activityId: string,
  formData?: FormData,
): Promise<void> {
  const { db } = await staff();
  await db.from("crm_activities").delete().eq("id", activityId).eq("contact_id", id);
  redirect(leadBack(formData, id));
}

export async function addTask(id: string, formData: FormData): Promise<void> {
  const { db, user } = await staff();
  const title = str(formData, "title", 200);
  const due = str(formData, "due", 20);
  if (title)
    await db.from("crm_tasks").insert({
      contact_id: id,
      title,
      due_at: /^\d{4}-\d{2}-\d{2}$/.test(due) ? `${due}T17:00:00Z` : null,
      created_by: user.id,
      assigned_to: user.id,
    });
  redirect(leadBack(formData, id));
}

export async function toggleTask(
  id: string,
  taskId: string,
  done: boolean,
  formData?: FormData,
): Promise<void> {
  const { db } = await staff();
  await db
    .from("crm_tasks")
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq("id", taskId);
  redirect(leadBack(formData, id));
}

export async function deleteContact(id: string, formData: FormData): Promise<void> {
  const { db, user, supabase } = await staff();
  if (str(formData, "confirm", 10) !== "DELETE")
    redirect(withQ(leadBack(formData, id), "error=confirm"));
  await db.from("crm_contacts").delete().eq("id", id);
  await audit(supabase, user.id, "crm.contact_delete", id);
  const close = str(formData, "close", 600);
  redirect(
    withQ(/^\/admin\/leads(\?|$)/.test(close) ? close : "/admin/leads", "deleted=1"),
  );
}

/** Leads list: add or remove a tag, or move a stage, for the ticked people or everyone in the filter. */
export async function bulkLeads(formData: FormData): Promise<void> {
  const { db, user, supabase } = await staff();
  const backTo = back(formData, "/admin/leads?view=list");
  const uuid = /^[0-9a-f-]{36}$/;
  const ids = (
    str(formData, "scope", 10) === "all"
      ? str(formData, "all_ids", 200000).split(",")
      : formData.getAll("ids").map(String)
  ).filter((x) => uuid.test(x));
  const op = str(formData, "op", 20);
  const value = str(formData, "value", 60);
  if (!ids.length || !value) redirect(`${backTo}&bulk=0`);
  if (op === "delete") {
    // Deleting is for good, so the person must type DELETE in the box.
    if (value !== "DELETE") redirect(`${backTo}&bulk_error=confirm`);
    for (let i = 0; i < ids.length; i += 200)
      await db
        .from("crm_contacts")
        .delete()
        .in("id", ids.slice(i, i + 200));
    await audit(supabase, user.id, "crm.bulk_delete", "", { count: ids.length });
    revalidatePath("/admin/leads");
    redirect(`${backTo}&bulk_deleted=${ids.length}`);
  }
  if (op === "stage") {
    const stage = CRM_STAGES.find(
      (s) => s.key === value || s.label.toLowerCase() === value.toLowerCase(),
    )?.key;
    if (!stage) redirect(`${backTo}&bulk=0`);
    for (const id of ids) await setStage(db, id, stage, user.id);
  } else if (op === "remove_tag") {
    const { data: t } = await db
      .from("member_tags")
      .select("id")
      .ilike("name", value)
      .maybeSingle();
    if (t) await untagContacts(db, t.id as string, ids);
  } else {
    const tagId = await ensureTag(db, value, user.id);
    if (tagId) await tagContacts(db, tagId, ids);
  }
  await audit(supabase, user.id, `crm.bulk_${op}`, value, { count: ids.length });
  revalidatePath("/admin/leads");
  redirect(`${backTo}&bulk=${ids.length}`);
}

/** Record or remove email permission for one lead (CASL), with a note on how it was given. */
export async function setEmailPermission(id: string, formData: FormData): Promise<void> {
  const { db, user } = await staff();
  const choice = str(formData, "permission", 20);
  const note = str(formData, "note", 200);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> =
    choice === "express"
      ? {
          email_consent_at: now,
          unsubscribed_at: null,
          consent_note: note || "Agreed to get our emails (recorded by the team)",
        }
      : choice === "enquiry"
        ? {
            implied_consent_until: impliedUntil(now, "enquiry"),
            consent_note: note || "Asked about our services",
          }
        : choice === "customer"
          ? {
              implied_consent_until: impliedUntil(now, "customer"),
              consent_note: note || "Client of the studio",
            }
          : { unsubscribed_at: now };
  await db
    .from("crm_contacts")
    .update({ ...patch, updated_at: now })
    .eq("id", id);
  if (choice === "unsubscribe")
    await db
      .from("crm_automation_runs")
      .update({ status: "stopped", stop_reason: "Unsubscribed", updated_at: now })
      .eq("contact_id", id)
      .eq("status", "active");
  await logActivity(
    db,
    id,
    "edit",
    choice === "unsubscribe"
      ? "Unsubscribed from emails (by the team)"
      : `Email permission recorded: ${String(patch.consent_note)}`,
    user.id,
  );
  redirect(withQ(leadBack(formData, id), "saved=1"));
}

export async function stopAutomationRun(
  id: string,
  automationId: string,
  formData?: FormData,
): Promise<void> {
  const { db } = await staff();
  await db
    .from("crm_automation_runs")
    .update({
      status: "stopped",
      stop_reason: "Stopped by the team",
      updated_at: new Date().toISOString(),
    })
    .eq("contact_id", id)
    .eq("automation_id", automationId);
  redirect(leadBack(formData, id));
}

/** Drag and drop on the Leads board: move one lead to another stage without leaving the page. */
export async function moveLead(id: string, stage: string): Promise<{ ok: boolean }> {
  const { db, user } = await staff();
  if (!/^[0-9a-f-]{36}$/.test(id) || !isStage(stage)) return { ok: false };
  await setStage(db, id, stage, user.id);
  revalidatePath("/admin/leads");
  return { ok: true };
}

/**
 * "Became a client" (owners and admins): one tap after a consultation. Creates or links the app
 * account, gives CK Membership by hand (complimentary or cash), optionally a training under her
 * trainings, marks the consultation done, moves the lead to Client and, if ticked, emails her.
 * Never touches a Stripe subscription.
 */
export async function becomeClient(id: string, formData: FormData): Promise<void> {
  const { db, user, supabase } = await requireStaff(OPS);
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/leads");
  const to = (q: string) => withQ(leadBack(formData, id), q);
  const { data } = await db.from("crm_contacts").select("*").eq("id", id).maybeSingle();
  if (!data) redirect("/admin/leads");
  const c = data as {
    id: string;
    user_id: string | null;
    first_name: string;
    last_name: string;
    email: string | null;
    phone: string | null;
    implied_consent_until: string | null;
  };
  const typed = str(formData, "email", 200);
  const email = c.email ?? (typed ? cleanEmail(typed) : null);
  if (!c.user_id && !email) redirect(to("error=client_email"));
  const first = str(formData, "first_name", 60) || c.first_name;
  const last = str(formData, "last_name", 60) || c.last_name;
  const membership = clientMembership(
    str(formData, "membership", 20),
    formData.get("monthly"),
  );
  const programId = str(formData, "program_id", 40);
  const notify = formData.get("notify") === "on";

  let userId = c.user_id;
  let created = false;
  let membershipSkipped = false;
  let training: string | null = null;
  try {
    if (!userId) {
      const made = await createMember(db, {
        first,
        last,
        email: email!,
        phone: c.phone ? normalizePhone(c.phone) : null,
      });
      userId = made.id;
      created = made.created;
    }
    const now = new Date().toISOString();
    const contactUpdate: Record<string, unknown> = { user_id: userId, updated_at: now };
    if (!c.email && email) contactUpdate.email = email;
    if (!c.first_name && first) contactUpdate.first_name = first;
    if (!c.last_name && last) contactUpdate.last_name = last;
    // A client of the studio: CASL implied consent for 2 years (never shortens a longer one).
    const until = impliedUntil(now, "customer");
    if (!c.implied_consent_until || c.implied_consent_until < until) {
      contactUpdate.implied_consent_until = until;
      contactUpdate.consent_note = "Client of the studio";
    }
    const { error: linkError } = await db
      .from("crm_contacts")
      .update(contactUpdate)
      .eq("id", id);
    if (linkError) await db.from("crm_contacts").update({ user_id: userId }).eq("id", id);

    if (membership.kind !== "none") {
      const { data: m } = await db
        .from("memberships")
        .select("provider")
        .eq("user_id", userId)
        .maybeSingle();
      if (m && m.provider !== "manual") membershipSkipped = true;
      else {
        const row = {
          user_id: userId,
          provider: "manual",
          source: "manual",
          entitlement: "ck_member",
          status: "active",
          period_end: null,
          cancel_at_period_end: false,
          started_at: now,
        };
        const { error } = await db.from("memberships").upsert(
          {
            ...row,
            manual_kind: membership.kind,
            manual_monthly: membership.monthly,
          },
          { onConflict: "user_id" },
        );
        if (error) await db.from("memberships").upsert(row, { onConflict: "user_id" });
      }
    }
    if (/^[0-9a-f-]{36}$/.test(programId)) {
      await grantAccess(db, userId!, programId, {
        by: user.id,
        membership: membership.kind !== "none",
      });
      const { data: p } = await db
        .from("programs")
        .select("title")
        .eq("id", programId)
        .maybeSingle();
      training = (p?.title as string | undefined) ?? "A training";
    }
  } catch {
    redirect(to("error=client"));
  }

  // The consultation that just happened (if any) is marked done, in Google Calendar too.
  const today = dayKey(new Date(), BOOKING_TZ);
  const endOfToday = zonedTime(addDays(today, 1), "00:00", BOOKING_TZ);
  const { data: books } = await db.from("bookings").select("*").eq("contact_id", id);
  const consult = consultToComplete(
    (books ?? []) as { id: string; status: string; starts_at: string }[],
    endOfToday,
  );
  if (consult) {
    await db.from("bookings").update({ status: "completed" }).eq("id", consult.id);
    await syncBookingEvent(db, {
      ...(consult as unknown as EventBooking),
      status: "completed",
    });
  }

  let emailed: "set_password" | "welcome" | null = null;
  if (notify) {
    if (created && email) {
      const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
      if (site) {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: `${site}/auth/callback?next=/reset-password`,
        });
        if (!error) emailed = "set_password";
      }
    } else if (membership.kind !== "none" && !membershipSkipped) {
      if (await sendMemberEmail(userId!, "membership_welcome")) emailed = "welcome";
    }
  }

  const line = clientSummary({
    created,
    membership,
    membershipSkipped,
    training,
    consult: Boolean(consult),
    emailed,
  });
  const note = str(formData, "note", 2000);
  await logActivity(db, id, "note", note ? `${line} ${note}` : line, user.id);
  await setStage(db, id, "client", user.id, "Became a client");
  await audit(supabase, user.id, "crm.became_client", id, {
    user_id: userId,
    created,
    membership: membership.kind,
    monthly: membership.monthly,
    membershipSkipped,
    programId: programId || null,
    consult: consult?.id ?? null,
    emailed,
  });
  revalidatePath("/admin/leads");
  redirect(to(`client=${created ? "new" : "linked"}`));
}
