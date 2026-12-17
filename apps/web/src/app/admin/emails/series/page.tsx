import type { Metadata } from "next";
import Link from "next/link";
import { AUTOMATION_TRIGGERS, automationDays, sourceLabel, stageLabel } from "@ck/core";
import { Flash, Panel, Status, chipCls } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin";
import { EmailHeader } from "@/components/admin/EmailTabs";
import type { AutomationRow } from "@/lib/automations";
import { CRM_ROLES, readAll } from "@/lib/leads";

export const metadata: Metadata = { title: "Automations" };

export default async function Automations({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff([...CRM_ROLES]);
  const [{ data, error }, { data: tags }, { rows: runs }] = await Promise.all([
    db.from("crm_automations").select("*").order("created_at"),
    db.from("member_tags").select("id,name"),
    // Read in pages: the database returns at most 1,000 rows at a time.
    readAll<{ automation_id: string; status: string }>((x, y) =>
      db
        .from("crm_automation_runs")
        .select("automation_id,status")
        .order("automation_id")
        .order("contact_id")
        .range(x, y),
    ),
  ]);
  const list = (data ?? []) as AutomationRow[];
  const tagName = new Map(
    ((tags ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]),
  );
  const stat = (id: string, st: string) =>
    runs.filter((r) => r.automation_id === id && r.status === st).length;
  const when = (a: AutomationRow) =>
    a.trigger_type === "tag_added"
      ? `Tag "${tagName.get(a.trigger_value) ?? "?"}" is added`
      : a.trigger_type === "stage"
        ? `Moves to ${stageLabel(a.trigger_value)}`
        : a.trigger_type === "new_lead"
          ? `New lead${a.trigger_value ? ` from ${sourceLabel(a.trigger_value)}` : ""}`
          : (AUTOMATION_TRIGGERS.find((t) => t.key === a.trigger_type)?.label ??
            a.trigger_type);
  return (
    <>
      <EmailHeader on="automations" />
      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-2" aria-label="Automation type">
          <Link href="/admin/emails/series" aria-current="page" className={chipCls(true)}>
            Email journeys
          </Link>
          <Link href="/admin/emails/app" className={chipCls(false)}>
            Built-in app emails
          </Link>
        </nav>
        <Link
          href="/admin/emails/series/new"
          className="ml-auto inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand"
        >
          + New automation
        </Link>
      </div>
      <p className="text-sm text-muted">
        An automation sends a series of emails on its own, a set number of days apart,
        when something happens to a lead: a tag is added, they move to a stage, they are
        new, or they book a consultation. It stops when they reach a stop stage. Each lead
        goes through an automation once.
      </p>
      {error ? (
        <Flash bad>
          Automations are not ready yet. Run the latest database update (0037).
        </Flash>
      ) : null}
      {sp.deleted ? <Flash>Automation deleted.</Flash> : null}
      {list.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((a) => {
            const days = automationDays(a.steps ?? []);
            const total = days[days.length - 1] ?? 0;
            return (
              <Link
                key={a.id}
                href={`/admin/emails/series/${a.id}`}
                className="block rounded-[14px] border border-[#e3e5ee] bg-white p-5  hover:ring-brand/30"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <b className="block font-display text-lg text-brand">{a.name}</b>
                    <span className="text-sm text-muted">Starts when: {when(a)}</span>
                  </div>
                  <Status tone={a.active ? "ok" : "mute"}>
                    {a.active ? "On" : "Off"}
                  </Status>
                </div>
                <p className="mt-3 text-sm font-semibold">
                  {(a.steps ?? []).length} emails over {total} days
                </p>
                <div className="relative mt-3 h-6" aria-hidden="true">
                  <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-[#e6e9f0]" />
                  {days.map((d, i) => (
                    <span
                      key={i}
                      title={`Day ${d}`}
                      className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                      style={{
                        left: `${total ? (d / total) * 96 + 2 : 2 + i * 10}%`,
                        background: a.active ? "#C79A3B" : "#b8bfcf",
                      }}
                    />
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-muted">
                  <span>Day 0</span>
                  <span>Day {total}</span>
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ["In it now", stat(a.id, "active")],
                      ["Finished", stat(a.id, "done")],
                      ["Stopped", stat(a.id, "stopped")],
                    ] as const
                  ).map(([l, n]) => (
                    <div key={l} className="rounded-xl bg-page py-2">
                      <dt className="text-[11px] font-bold text-muted">{l}</dt>
                      <dd className="font-display text-xl text-brand">{n}</dd>
                    </div>
                  ))}
                </dl>
              </Link>
            );
          })}
        </div>
      ) : (
        <Panel>
          <p className="text-sm text-muted">
            No automations yet. Ideas: a welcome series for new leads; a 3-email Winter
            Challenge series when you tag someone &quot;Winter interest&quot;; a &quot;how
            did it go?&quot; email after a consultation.
          </p>
        </Panel>
      )}
    </>
  );
}
