"use server";

import { redirect } from "next/navigation";
import {
  AUTOMATION_TRIGGERS,
  CRM_SOURCES,
  CRM_STAGES,
  cleanSteps,
  isStage,
} from "@ck/core";
import { imageUrlOf } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { audit, requireStaff } from "@/lib/admin";
import { triggerAutomations } from "@/lib/automations";
import { CRM_ROLES, readAll } from "@/lib/leads";
import { sendRaw } from "@/lib/email/send";
import { renderCampaign } from "@ck/core";

const staff = () => requireStaff([...CRM_ROLES]);
const str = (f: FormData, k: string, max = 500) =>
  String(f.get(k) ?? "")
    .trim()
    .slice(0, max);

export async function saveAutomation(id: string, formData: FormData): Promise<void> {
  const { db, user, supabase } = await staff();
  const type = str(formData, "trigger_type", 20);
  if (!AUTOMATION_TRIGGERS.some((t) => t.key === type))
    redirect(`/admin/emails/series/${id}?error=trigger`);
  const value =
    type === "tag_added"
      ? str(formData, "trigger_tag", 40)
      : type === "stage"
        ? str(formData, "trigger_stage", 40)
        : type === "new_lead"
          ? str(formData, "trigger_source", 40)
          : "";
  if (type === "tag_added" && !/^[0-9a-f-]{36}$/.test(value))
    redirect(`/admin/emails/series/${id}?error=tag`);
  if (type === "stage" && !isStage(value))
    redirect(`/admin/emails/series/${id}?error=stage`);
  if (type === "new_lead" && value && !CRM_SOURCES.some((s) => s.key === value))
    redirect(`/admin/emails/series/${id}?error=trigger`);
  const steps = cleanSteps(
    Array.from({ length: 10 }, (_, i) => ({
      delay_days: Number(formData.get(`s${i}_delay`) ?? 0),
      subject: str(formData, `s${i}_subject`, 150),
      heading: str(formData, `s${i}_heading`, 150),
      body: str(formData, `s${i}_body`, 6000),
      cta_label: str(formData, `s${i}_cta_label`, 40),
      cta_url: str(formData, `s${i}_cta_url`, 500),
      skip_if: str(formData, `s${i}_skip`, 10) as "" | "joined" | "member",
      image_path: str(formData, `s${i}_image`, 120),
    })),
  );
  if (!steps.length) redirect(`/admin/emails/series/${id}?error=steps`);
  const row = {
    name: str(formData, "name", 100) || "Untitled automation",
    active: formData.get("active") === "on",
    trigger_type: type,
    trigger_value: value,
    stop_stages: formData
      .getAll("stop_stage")
      .map(String)
      .filter((s) => CRM_STAGES.some((x) => x.key === s)),
    steps,
    updated_at: new Date().toISOString(),
  };
  let saved = id;
  if (id === "new") {
    const { data, error } = await db
      .from("crm_automations")
      .insert({ ...row, created_by: user.id })
      .select("id")
      .single();
    if (error || !data) redirect("/admin/emails/series?error=save");
    saved = data.id as string;
  } else {
    const { error } = await db.from("crm_automations").update(row).eq("id", id);
    if (error) redirect(`/admin/emails/series/${id}?error=save`);
  }
  await audit(supabase, user.id, "crm.automation_save", saved, { active: row.active });
  redirect(`/admin/emails/series/${saved}?saved=1`);
}

const PICTURES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Stores one picture for an automation email. The email only uses it once the automation is saved. */
export async function uploadSeriesPicture(
  formData: FormData,
): Promise<{ path?: string; url?: string | null; error?: string }> {
  const { db } = await staff();
  const file = formData.get("image");
  if (
    !(file instanceof File) ||
    !file.size ||
    !PICTURES[file.type] ||
    file.size > 2_097_152
  )
    return { error: "Choose a JPG, PNG, WebP or GIF under 2 MB." };
  const path = `emails/${crypto.randomUUID()}.${PICTURES[file.type]}`;
  const { error } = await db.storage
    .from("program-thumbnails")
    .upload(path, file, { contentType: file.type });
  if (error) return { error: "The picture did not upload. Try again." };
  return { path, url: imageUrlOf(path) };
}

export async function deleteAutomation(id: string): Promise<void> {
  const { db, user, supabase } = await staff();
  await db.from("crm_automations").delete().eq("id", id);
  await audit(supabase, user.id, "crm.automation_delete", id);
  redirect("/admin/emails/series?deleted=1");
}

/** Put everyone who ALREADY has the trigger tag or stage into the series (it only catches new ones otherwise). */
export async function enrollExisting(id: string): Promise<void> {
  const { db } = await staff();
  const { data: a } = await db
    .from("crm_automations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!a || !a.active) redirect(`/admin/emails/series/${id}?error=inactive`);
  let ids: string[] = [];
  if (a.trigger_type === "tag_added") {
    const { rows } = await readAll<{ contact_id: string }>((x, y) =>
      db
        .from("crm_contact_tags")
        .select("contact_id")
        .eq("tag_id", a.trigger_value)
        .order("contact_id")
        .range(x, y),
    );
    ids = rows.map((r) => r.contact_id);
  } else if (a.trigger_type === "stage") {
    const { rows } = await readAll<{ id: string }>((x, y) =>
      db
        .from("crm_contacts")
        .select("id")
        .eq("stage", a.trigger_value)
        .order("id")
        .range(x, y),
    );
    ids = rows.map((r) => r.id);
  }
  await triggerAutomations(db, a.trigger_type, a.trigger_value, ids);
  redirect(`/admin/emails/series/${id}?enrolled=${ids.length}`);
}

/** Sends one step to the signed-in staff member, to check it. */
export async function testStep(id: string, step: number): Promise<void> {
  const { db, user } = await staff();
  const { data: a } = await db
    .from("crm_automations")
    .select("name, steps")
    .eq("id", id)
    .maybeSingle();
  const s = (a?.steps as ReturnType<typeof cleanSteps> | undefined)?.[step];
  if (!s || !user.email) redirect(`/admin/emails/series/${id}?error=test`);
  const site = (
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
  ).replace(/\/$/, "");
  const mail = renderCampaign(
    {
      subject: `[Test] ${s.subject}`,
      preheader: "",
      heading: s.heading || s.subject,
      body: s.body,
      imageUrl: imageUrlOf(s.image_path ?? null),
      ctaLabel: s.cta_label,
      ctaUrl: s.cta_url,
    },
    { name: "Priya" },
    {
      siteUrl: site,
      mailingAddress: await mailingAddress(db),
      unsubscribeUrl: `${site}/unsubscribe-sample`,
      reason: "Test of an automation email.",
    },
  );
  const ok = await sendRaw({ to: user.email, ...mail });
  redirect(
    `/admin/emails/series/${id}?${ok ? `test=${encodeURIComponent(user.email)}` : "error=test"}`,
  );
}
