import "server-only";
import { CAMPAIGN_PRESETS, type AutomationStep } from "@ck/core";
import type { AutomationChoice, TemplateChoice } from "@/components/admin/CampaignForm";
import { imageUrlOf } from "@/lib/email/campaign";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;

const NOTES: Record<string, string> = {
  setup: "For people who signed up but did not finish setup",
  diet: "A new meal plan, with a link to it",
  promo: "Offer box with a code and a deadline",
  winter: "A seasonal offer or challenge",
  training: "Announce a new training",
  news: "A short update from the studio",
};

/** Ready-made templates plus the ones the owners saved (Email -> Templates). */
export async function emailTemplates(db: Db): Promise<TemplateChoice[]> {
  const { data } = await db
    .from("email_templates")
    .select("*")
    .order("created_at", { ascending: false });
  const saved = (
    (data ?? []) as {
      id: string;
      name: string;
      subject: string;
      preheader: string;
      heading: string;
      body: string;
      cta_label: string;
      cta_url: string;
      image_path: string | null;
      created_at: string;
    }[]
  ).map((t) => ({
    id: t.id,
    label: t.name,
    note: `Saved ${new Date(t.created_at).toLocaleDateString("en-CA", { timeZone: "America/Vancouver", month: "short", day: "numeric" })}`,
    subject: t.subject,
    preheader: t.preheader,
    heading: t.heading,
    body: t.body,
    cta_label: t.cta_label,
    cta_url: t.cta_url,
    image_path: t.image_path,
    image_url: imageUrlOf(t.image_path),
  }));
  const ready = CAMPAIGN_PRESETS.map((p) => ({
    id: `preset:${p.key}`,
    label: p.label,
    note: NOTES[p.key] ?? "Ready-made",
    subject: p.subject,
    preheader: p.preheader,
    heading: p.heading,
    body: p.body,
    cta_label: p.ctaLabel,
    cta_url: p.ctaUrl,
  }));
  return [...saved, ...ready];
}

/** Everything the campaign builder needs besides the campaign itself. */
export async function builderData(db: Db) {
  const [{ data: tags }, { data: trainings }, { data: autos }, templates] =
    await Promise.all([
      db.from("member_tags").select("id,name").order("name"),
      db.from("programs").select("id,title,slug").order("sort_order"),
      db.from("crm_automations").select("id,name,active,steps").order("name"),
      emailTemplates(db),
    ]);
  const automations: AutomationChoice[] = (
    (autos ?? []) as {
      id: string;
      name: string;
      active: boolean;
      steps: AutomationStep[];
    }[]
  ).map((a) => ({
    id: a.id,
    name: a.name,
    active: a.active,
    steps: (a.steps ?? []).map((s) => ({ delay_days: s.delay_days, subject: s.subject })),
  }));
  return {
    tags: (tags ?? []) as { id: string; name: string }[],
    trainings: (trainings ?? []) as { id: string; title: string; slug: string }[],
    automations,
    templates,
  };
}

/** "YYYY-MM-DDTHH:mm" in Vancouver time, for the schedule box. */
export function localInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
