import Link from "next/link";
import {
  FOLLOW_UP_GROUPS,
  followUpEmail,
  matchesResult,
  renderCampaign,
  RESULT_FILTERS,
} from "@ck/core";
import { followUpCampaign } from "@/app/admin/actions";
import { OPS, requireStaff } from "@/lib/admin";
import { siteBase, imageUrlOf, toCampaign, type CampaignRow } from "@/lib/email/campaign";
import { mailingAddress } from "@/lib/email/mailing";
import type { PersonResult } from "@/lib/email/results";
import { readAll } from "@/lib/leads";

/** Who each follow-up is for, in plain words. */
const WHY: Record<(typeof FOLLOW_UP_GROUPS)[number], string> = {
  not_opened: "They have not seen the first email.",
  opened_no_click: "They read it but did not tap the button.",
  clicked_no_join: "They tapped the button but have no account yet.",
  quiet: "All three groups together. Use this or the other three, not both.",
};

const frame = "absolute left-0 top-0 origin-top-left border-0 bg-white";

/** "Send a follow-up email": what each group would get, as a real preview. Nothing is sent from here. */
export async function FollowUps({
  campaignId,
  rows,
}: {
  campaignId: string;
  rows: PersonResult[];
}) {
  const { db } = await requireStaff(OPS);
  const [{ data }, address, runs] = await Promise.all([
    db.from("email_campaigns").select("*").eq("id", campaignId).maybeSingle(),
    mailingAddress(db),
    readAll<{ contact_id: string }>((x, y) =>
      db
        .from("crm_automation_runs")
        .select("contact_id,automation_id,crm_automations!inner(active)")
        .eq("status", "active")
        .eq("crm_automations.active", true)
        .order("contact_id")
        .order("automation_id")
        .range(x, y),
    ),
  ]);
  if (!data) return null;
  const c = data as CampaignRow;
  const busy = new Set(runs.rows.map((r) => r.contact_id));
  const site = siteBase();
  const cards = FOLLOW_UP_GROUPS.map((key) => {
    const people = rows.filter((r) => matchesResult(r, key));
    const ready = followUpEmail(key, c.cta_url);
    return {
      key,
      n: people.length,
      busy: people.filter((r) => busy.has(r.contactId)).length,
      label: RESULT_FILTERS.find((f) => f.key === key)?.label ?? key,
      ready: Boolean(ready),
      email: renderCampaign(
        { ...toCampaign(c), ...ready, imageUrl: imageUrlOf(c.image_path) },
        { name: "Priya" },
        {
          siteUrl: site,
          mailingAddress: address,
          unsubscribeUrl: `${site}/unsubscribe-sample`,
          reason:
            "You are getting this because you contacted or trained with Chardikala Fitness & Performance.",
        },
      ),
    };
  });
  const overlap = cards.find((x) => x.key === "quiet")?.busy ?? 0;
  return (
    <div className="mt-3 rounded-xl border-2 border-brand/30 bg-surface p-3">
      <p className="text-sm font-bold text-brand">Send a follow-up email</p>
      <p className="text-xs text-muted">
        Here is what each group would get. Choosing one makes a draft you can change, test
        and then send. Nothing goes out from this page.
      </p>
      {overlap ? (
        <p className="mt-2 rounded-lg bg-[#fff4d6] px-3 py-2 text-xs text-[#5c4510]">
          <b>{overlap} of these people are already getting automatic emails.</b> A
          follow-up would be extra.{" "}
          <Link href="/admin/emails/series" className="font-bold underline">
            See the automatic emails
          </Link>
        </p>
      ) : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((x) => {
          const pop = `follow-up-${x.key}`;
          return (
            <li
              key={x.key}
              className="flex min-w-0 flex-col rounded-xl border border-line bg-white p-3"
            >
              <p className="text-sm font-bold text-brand">
                {x.label} ({x.n})
              </p>
              <p className="min-h-8 text-xs text-muted">{WHY[x.key]}</p>
              <p className="mt-2 text-xs text-muted">
                Subject: <b className="text-brand">{x.email.subject}</b>
              </p>
              {x.ready ? null : (
                <p className="mt-1 text-xs text-muted">Same words as the first email.</p>
              )}
              <button
                type="button"
                popoverTarget={pop}
                aria-label={`Open the full preview: ${x.label}`}
                className="relative mt-2 block h-64 w-full overflow-hidden rounded-lg border border-line bg-white"
              >
                <iframe
                  title={`Preview for ${x.label}`}
                  srcDoc={x.email.html}
                  sandbox=""
                  loading="lazy"
                  tabIndex={-1}
                  aria-hidden="true"
                  className={`${frame} pointer-events-none h-[200%] w-[200%] scale-50`}
                />
              </button>
              <div className="mt-auto flex flex-wrap gap-2 pt-3">
                <button
                  type="button"
                  popoverTarget={pop}
                  className="inline-flex min-h-10 items-center rounded-[10px] bg-white px-4 text-sm font-semibold text-brand ring-1 ring-line"
                >
                  Preview
                </button>
                <form action={followUpCampaign.bind(null, campaignId, x.key)}>
                  <button
                    disabled={!x.n}
                    className="inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-40"
                  >
                    Use this email
                  </button>
                </form>
              </div>
              <div
                id={pop}
                popover="auto"
                className="m-auto w-[min(94vw,560px)] rounded-2xl border border-line bg-white p-4 shadow-2xl backdrop:bg-black/50"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-bold text-brand">
                      {x.label} ({x.n})
                    </p>
                    <p className="text-xs text-muted">
                      Subject: <b className="text-brand">{x.email.subject}</b>
                    </p>
                  </div>
                  <button
                    type="button"
                    popoverTarget={pop}
                    popoverTargetAction="hide"
                    className="min-h-10 rounded-full px-3 text-xs font-bold text-brand ring-1 ring-line"
                  >
                    Close
                  </button>
                </div>
                <iframe
                  title={`Full preview for ${x.label}`}
                  srcDoc={x.email.html}
                  sandbox=""
                  loading="lazy"
                  className="mt-3 h-[70vh] w-full rounded-xl border border-line bg-white"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
