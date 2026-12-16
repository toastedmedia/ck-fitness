import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_DAILY_PLAN } from "@ck/core";
import { CampaignForm } from "@/components/admin/CampaignForm";
import { Flash, H1 } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { builderData } from "@/lib/email/builder";
import { siteBase } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { saveCampaign } from "../../actions";

export const metadata: Metadata = { title: "Create campaign" };

export default async function NewCampaign({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    mode?: string;
    training?: string;
    leads?: string;
    lead_tag?: string;
    template?: string;
    setup?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const data = await builderData(db);
  const setup = sp.setup === "not_done" || sp.setup === "done" ? sp.setup : "";
  const t = data.templates.find(
    (x) => x.id === (sp.template ?? (setup === "not_done" ? "preset:setup" : "")),
  );
  return (
    <>
      <Link
        href="/admin/emails/campaigns"
        className="text-sm font-bold text-brand underline"
      >
        ← Campaigns
      </Link>
      <H1 sub="Four steps: who gets it, the email, the subject, then send.">
        Create campaign
      </H1>
      {sp.error ? (
        <Flash bad>
          Could not save. Add a subject and a message, and keep any picture or GIF under 2
          MB.
        </Flash>
      ) : null}
      <CampaignForm
        action={saveCampaign.bind(null, "new")}
        initial={{
          name: t ? t.label : "",
          subject: t?.subject ?? "",
          preheader: t?.preheader ?? "",
          heading: t?.heading ?? "",
          body: t?.body ?? "",
          cta_label: t?.cta_label ?? "",
          cta_url: t?.cta_url ?? "",
          plan: "all",
          tag: "",
          consent: "news",
          trainingMode: ["has", "lacks"].includes(sp.mode ?? "") ? sp.mode! : "any",
          training: sp.training ?? "",
          setup,
          kind: setup ? "members" : sp.leads || !sp.training ? "leads" : "members",
          leadTags: sp.lead_tag ? [sp.lead_tag] : [],
          leadExclude: [],
          leadStages: [],
          followUp: "",
          leadJoined: "",
          dailyPlan: DEFAULT_DAILY_PLAN,
        }}
        tags={data.tags}
        trainings={data.trainings}
        automations={data.automations}
        templates={data.templates}
        imageUrl={t?.image_url ?? null}
        siteUrl={siteBase()}
        mailingAddress={await mailingAddress(db)}
      />
    </>
  );
}
