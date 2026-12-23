import Link from "next/link";
import { GUIDE_ROLES, KB_GROUPS, type Guide } from "@ck/core";
import { ABtn, Panel, aInput, btnCls } from "@/components/admin/ui";
import { removeGuide, saveGuide } from "./actions";

const ROLE_LABEL: Record<string, string> = {
  owner: "Owners",
  admin: "Admins",
  coach: "Coaches",
  support: "Support",
  content_manager: "Content",
};
const PAGES: [string, string][] = [
  ["/admin", "Today"],
  ["/admin/users", "Members"],
  ["/admin/leads", "Leads"],
  ["/admin/calendar", "Calendar"],
  ["/admin/accountability", "Call list"],
  ["/admin/support", "Support inbox"],
  ["/admin/community", "Community"],
  ["/admin/coach", "Ask Coach"],
  ["/admin/programs", "Trainings"],
  ["/admin/videos", "Videos"],
  ["/admin/meal-plans", "Meal plans"],
  ["/admin/reports", "Daily report"],
  ["/admin/banners", "Home banners"],
  ["/admin/whatsapp", "WhatsApp"],
  ["/admin/emails", "Email"],
  ["/admin/notifications", "Push notifications"],
  ["/admin/push-automations", "Automatic pushes"],
  ["/admin/sms", "Text messages"],
  ["/admin/billing", "Payments"],
  ["/admin/kpis", "KPIs"],
  ["/admin/settings", "Settings"],
  ["/admin/assistant", "Assistant settings"],
];

/** One form for a new guide and for the owners' version of an existing one. */
export function GuideForm({
  guide,
  from,
  saved,
}: {
  guide: Partial<Guide>;
  /** The question or suggestion this answers. */
  from?: string;
  /** True when a saved version exists that can be removed. */
  saved?: boolean;
}) {
  const lab = "grid gap-1 text-sm font-bold text-brand";
  const slug = guide.slug ?? null;
  const href = guide.href ?? "/admin";
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
      <form id="guide-form" action={saveGuide.bind(null, slug)} className="contents">
        {from ? <input type="hidden" name="from" value={from} /> : null}
        <Panel>
          <div className="grid gap-4">
            <label className={lab}>
              Title (start with a verb: &quot;Book a consultation&quot;)
              <input
                name="title"
                required
                minLength={3}
                maxLength={140}
                defaultValue={guide.title}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Steps, one on each line
              <textarea
                name="steps"
                required
                rows={8}
                defaultValue={guide.steps?.join("\n")}
                className={`${aInput} py-2 leading-relaxed`}
              />
            </label>
            <label className={lab}>
              Good to know (optional)
              <textarea
                name="note"
                rows={2}
                maxLength={800}
                defaultValue={guide.note}
                className={`${aInput} py-2`}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <ABtn variant="primary">Save the guide</ABtn>
              <Link
                href={slug ? `/admin/guides/${slug}` : "/admin/guides"}
                className={btnCls()}
              >
                Cancel
              </Link>
            </div>
          </div>
        </Panel>
        <Panel title="Where it belongs">
          <div className="grid gap-4">
            <label className={lab}>
              Section
              <select
                name="place"
                defaultValue={guide.place ?? "start"}
                className={aInput}
              >
                {KB_GROUPS.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={lab}>
              Page it is about
              <select name="href" defaultValue={href} className={aInput}>
                {PAGES.some(([v]) => v === href) ? null : (
                  <option value={href}>{href}</option>
                )}
                {PAGES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-bold text-brand">
                Who it is for (tick nobody for everyone)
              </legend>
              {GUIDE_ROLES.map((r) => (
                <label key={r} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="who"
                    value={r}
                    defaultChecked={guide.who?.includes(r)}
                    className="size-4 accent-brand"
                  />
                  {ROLE_LABEL[r]}
                </label>
              ))}
              <p className="text-xs text-muted">
                Owners and admins can read every guide.
              </p>
            </fieldset>
            <label className={lab}>
              Minutes to read
              <input
                type="number"
                name="minutes"
                min={1}
                max={60}
                defaultValue={guide.minutes ?? 3}
                className={aInput}
              />
            </label>
            <label className={lab}>
              Other words people may search for
              <input
                name="keywords"
                maxLength={400}
                defaultValue={guide.keywords}
                className={aInput}
              />
            </label>
          </div>
        </Panel>
      </form>
      {saved && slug ? (
        <form action={removeGuide.bind(null, slug)}>
          <ABtn variant="danger">Remove our version</ABtn>
          <p className="mt-1 text-xs text-muted">
            A guide that came with Admin goes back to its original words. One you wrote is
            deleted.
          </p>
        </form>
      ) : null}
    </div>
  );
}
