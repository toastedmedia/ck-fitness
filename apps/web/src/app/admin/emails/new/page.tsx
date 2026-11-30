import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_DAILY_PLAN } from "@ck/core";
import { CampaignForm } from "@/components/admin/CampaignForm";
import { Flash, H1 } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { siteBase } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { saveCampaign } from "../../actions";

export const metadata: Metadata = { title: "Create email" };

export default async function NewCampaign({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    mode?: string;
    training?: string;
    leads?: string;
    lead_tag?: string;
  }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireStaff(OPS);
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
      <Link href="/admin/emails" className="text-sm font-bold text-brand underline">
        ← All emails
      </Link>
      <H1>Create email</H1>
      {sp.error ? (
        <Flash bad>
          Could not save. Add a subject and a message, and keep any picture or GIF under 2
          MB.
        </Flash>
      ) : null}
      <CampaignForm
        action={saveCampaign.bind(null, "new")}
        initial={{
          name: "",
          subject: "",
          preheader: "",
          heading: "",
          body: "",
          cta_label: "",
          cta_url: "",
          plan: "all",
          tag: "",
          consent: "news",
          trainingMode: ["has", "lacks"].includes(sp.mode ?? "") ? sp.mode! : "any",
          training: sp.training ?? "",
          kind: sp.leads ? "leads" : "members",
          leadTags: sp.lead_tag ? [sp.lead_tag] : [],
          leadExclude: [],
          leadStages: [],
          followUp: "",
          leadJoined: "",
          dailyPlan: DEFAULT_DAILY_PLAN,
        }}
        tags={tags ?? []}
        trainings={trainings ?? []}
        imageUrl={null}
        siteUrl={siteBase()}
        automations={automations ?? []}
        mailingAddress={await mailingAddress(supabase)}
      />
    </>
  );
}
