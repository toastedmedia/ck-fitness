import type { Metadata } from "next";
import Link from "next/link";
import { renderCampaign } from "@ck/core";
import { Thumb } from "@/components/admin/CampaignForm";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { ABtn, Flash, chipCls } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { emailTemplates } from "@/lib/email/builder";
import { siteBase } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import { deleteEmailTemplate } from "../../actions";

export const metadata: Metadata = { title: "Templates" };

/** Ready-made and saved email designs. Use one to start a campaign. */
export default async function Templates({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; deleted?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [all, address] = await Promise.all([emailTemplates(db), mailingAddress(db)]);
  const show = sp.show === "saved" ? "saved" : sp.show === "ready" ? "ready" : "all";
  const list = all.filter((t) =>
    show === "saved"
      ? !t.id.startsWith("preset:")
      : show === "ready"
        ? t.id.startsWith("preset:")
        : true,
  );
  const site = siteBase();
  return (
    <>
      <EmailHeader on="templates" />
      {sp.deleted ? <Flash>Template deleted.</Flash> : null}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", "All"],
            ["saved", "Your saved"],
            ["ready", "Ready-made"],
          ] as const
        ).map(([k, label]) => (
          <Link
            key={k}
            href={`/admin/emails/templates?show=${k}`}
            aria-current={show === k ? "page" : undefined}
            className={chipCls(show === k)}
          >
            {label}
          </Link>
        ))}
        <span className="ml-auto text-xs text-muted">
          To save your own: build an email, then press “Save this design as a template” in
          step 2.
        </span>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted">No saved templates yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {list.map((t) => {
            const html = renderCampaign(
              {
                subject: t.subject,
                preheader: t.preheader,
                heading: t.heading,
                body: t.body,
                imageUrl: t.image_url ?? null,
                ctaLabel: t.cta_label,
                ctaUrl: t.cta_url,
              },
              { name: "Priya" },
              { siteUrl: site, mailingAddress: address },
            ).html;
            const saved = !t.id.startsWith("preset:");
            return (
              <div
                key={t.id}
                className="overflow-hidden rounded-2xl bg-white shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]"
              >
                <Thumb html={html} />
                <div className="p-3">
                  <b className="block text-sm text-brand">{t.label}</b>
                  <span className="text-xs text-muted">
                    {saved ? t.note : `Ready-made · ${t.note}`}
                  </span>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href={`/admin/emails/new?template=${encodeURIComponent(t.id)}`}
                      className="inline-flex min-h-9 items-center rounded-xl bg-brand px-3 text-xs font-bold text-on-brand"
                    >
                      Use this
                    </Link>
                    {saved ? (
                      <form action={deleteEmailTemplate.bind(null, t.id)}>
                        <ABtn variant="danger" className="min-h-9">
                          Delete
                        </ABtn>
                      </form>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
