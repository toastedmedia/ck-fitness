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
import { saveCampaign } from "../../../actions";

export const metadata: Metadata = { title: "Edit email" };

export default async function EditCampaign({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireStaff(OPS);
  const { data } = await supabase
    .from("email_campaigns")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const c = data as CampaignRow;
  if (c.status !== "draft") redirect(`/admin/emails/${id}`);
  const [{ data: tags }, { data: trainings }] = await Promise.all([
    supabase.from("member_tags").select("id,name").order("name"),
    supabase.from("programs").select("id,title,slug").order("sort_order"),
  ]);
  const { data: automations } = await supabase
    .from("crm_automations")
    .select("id,name,active")
    .order("name");
  return (
    <>
      <Link
        href={`/admin/emails/${id}`}
        className="text-sm font-bold text-brand underline"
      >
        ← Back
      </Link>
      <H1>Edit email</H1>
      {sp.error ? (
        <Flash bad>
          Could not save. Add a subject and a message, and keep any picture or GIF under 2
          MB.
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
        tags={tags ?? []}
        trainings={trainings ?? []}
        imageUrl={imageUrlOf(c.image_path)}
        siteUrl={siteBase()}
        automations={automations ?? []}
        mailingAddress={await mailingAddress(supabase)}
      />
    </>
  );
}
