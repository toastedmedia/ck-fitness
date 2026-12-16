import { RESULT_FILTERS } from "@ck/core";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DEFAULT_DAILY_PLAN } from "@ck/core";
import { CampaignForm } from "@/components/admin/CampaignForm";
import { Flash, H1 } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { imageUrlOf, siteBase, type CampaignRow } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { builderData, localInput } from "@/lib/email/builder";
import { saveCampaign } from "../../../actions";

export const metadata: Metadata = { title: "Edit email" };

export default async function EditCampaign({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; step?: string; saved?: string; test?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, db } = await requireStaff(OPS);
  const { data } = await supabase
    .from("email_campaigns")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const c = data as CampaignRow;
  if (c.status !== "draft") redirect(`/admin/emails/${id}`);
  const data2 = await builderData(db);
  const ERR: Record<string, string> = {
    when: "Pick a day and time at least a few minutes from now.",
    confirm: "Tick the box to confirm before sending.",
    send: "The test email did not send. Check the email connection.",
    save: "Could not save. Try again.",
  };
  return (
    <>
      <Link
        href="/admin/emails/campaigns"
        className="text-sm font-bold text-brand underline"
      >
        ← Campaigns
      </Link>
      <H1 sub="Four steps: who gets it, the email, the subject, then send.">{c.name}</H1>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.test ? (
        <Flash>Test sent to {sp.test}. Check your inbox (and spam).</Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          {ERR[sp.error] ??
            "Could not save. Add a subject and a message, and keep any picture or GIF under 2 MB."}
        </Flash>
      ) : null}
      <CampaignForm
        action={saveCampaign.bind(null, id)}
        initial={{
          name: c.name,
          subject: c.subject,
          preheader: c.preheader,
          heading: c.heading,
          body: c.body,
          cta_label: c.cta_label,
          cta_url: c.cta_url,
          plan: c.audience?.plan ?? "all",
          tag: c.audience?.tag_id ?? "",
          consent: c.audience?.consent ?? (c.audience?.training ? "news" : "offers"),
          trainingMode: c.audience?.has_training
            ? "has"
            : c.audience?.lacks_training
              ? "lacks"
              : "any",
          training: c.audience?.has_training ?? c.audience?.lacks_training ?? "",
          setup: c.audience?.setup ?? "",
          kind: c.audience?.kind ?? "members",
          leadTags: c.audience?.lead_tags ?? [],
          leadExclude: c.audience?.lead_exclude ?? [],
          leadStages: c.audience?.lead_stages ?? [],
          followUp: c.audience?.follow_up ?? "",
          leadJoined: c.audience?.lead_joined ?? "",
          fromCampaign: c.audience?.from_campaign ?? "",
          fromFilter: c.audience?.from_filter ?? "",
          fromLabel: c.audience?.from_campaign
            ? `${RESULT_FILTERS.find((f) => f.key === c.audience?.from_filter)?.label ?? "Everyone"} in the earlier email`
            : "",
          // A leads draft saved without numbers stays "all at once".
          dailyPlan:
            c.audience?.kind === "leads"
              ? (c.audience.daily_plan?.join(", ") ?? "")
              : DEFAULT_DAILY_PLAN,
        }}
        tags={data2.tags}
        trainings={data2.trainings}
        templates={data2.templates}
        imageUrl={imageUrlOf(c.image_path)}
        siteUrl={siteBase()}
        automations={data2.automations}
        startStep={Number(sp.step) || 2}
        canTest
        scheduledFor={localInput(
          (c as CampaignRow & { scheduled_for?: string | null }).scheduled_for,
        )}
        mailingAddress={await mailingAddress(supabase)}
      />
    </>
  );
}
