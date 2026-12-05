import Link from "next/link";
import { matchesResult, RESULT_FILTERS, resultTotals, type ResultFilter } from "@ck/core";
import { Panel } from "@/components/admin/ui";
import { followUpCampaign } from "@/app/admin/actions";
import type { PersonResult } from "@/lib/email/results";

const SHOWN = 200;
const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-CA", {
        month: "short",
        day: "numeric",
        timeZone: "America/Vancouver",
      })
    : "";

/** The funnel of a leads email and what happened to each person. */
export function CampaignResults({
  campaignId,
  rows,
  show,
  deliveryKnown,
}: {
  campaignId: string;
  rows: PersonResult[];
  show: string | undefined;
  /** False until Resend's delivery messages are connected. */
  deliveryKnown: boolean;
}) {
  const t = resultTotals(rows);
  const filter: ResultFilter = RESULT_FILTERS.some((f) => f.key === show)
    ? (show as ResultFilter)
    : "all";
  const list = rows.filter((r) => matchesResult(r, filter));
  const pct = (n: number) => (t.sent ? `${Math.round((n / t.sent) * 100)}%` : "");
  const tiles: [string, number | null, string][] = [
    ["Sent", t.sent, `of ${t.total}`],
    ["Delivered", deliveryKnown ? t.delivered : null, pct(t.delivered)],
    ["Bounced", deliveryKnown ? t.bounced : null, pct(t.bounced)],
    ["Opened (rough)", t.opened, pct(t.opened)],
    ["Clicked", t.clicked, pct(t.clicked)],
    ["Joined", t.joined, pct(t.joined)],
    ["Using the app", t.app, pct(t.app)],
    ["Notifications on", t.push, pct(t.push)],
    ["Paying", t.paid, pct(t.paid)],
    ["Access given", t.given, pct(t.given)],
  ];
  const mark = (on: boolean) => (on ? "✓" : "");
  return (
    <Panel title="Results">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map(([label, n, sub]) => (
          <div key={label} className="rounded-xl border border-line p-2">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-xl font-bold text-brand">
              {n ?? "—"}{" "}
              <span className="text-xs font-normal text-muted">
                {n === null ? "" : sub}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted">
        &quot;Opened&quot; is a rough guide: some mail apps open pictures by themselves
        and others block them. Joined, app and member numbers match people by email
        address.
        {t.complained ? ` ${t.complained} marked it as spam.` : ""}
        {deliveryKnown
          ? ""
          : " Delivered and bounced need the Resend connection (docs/ADMIN.md)."}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {RESULT_FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/emails/${campaignId}?show=${f.key}`}
            scroll={false}
            aria-current={filter === f.key ? "true" : undefined}
            className={`inline-flex min-h-9 items-center rounded-full border-2 px-3 text-xs font-bold ${filter === f.key ? "border-brand bg-brand text-on-brand" : "border-line text-brand"}`}
          >
            {f.label} ({rows.filter((r) => matchesResult(r, f.key)).length})
          </Link>
        ))}
      </div>
      <div className="mt-3 rounded-xl border-2 border-brand/30 bg-surface p-3">
        <p className="text-sm font-bold text-brand">Send a follow-up email</p>
        <p className="text-xs text-muted">
          Makes a new draft with the same design, going only to the people in that group.
          You can change the words, send yourself a test, then send.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["not_opened", "opened_no_click", "clicked_no_join", "quiet"] as const).map(
            (k) => {
              const n = rows.filter((r) => matchesResult(r, k)).length;
              const label = RESULT_FILTERS.find((f) => f.key === k)?.label ?? k;
              return (
                <form key={k} action={followUpCampaign.bind(null, campaignId, k)}>
                  <button
                    disabled={!n}
                    className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-on-brand disabled:opacity-40"
                  >
                    {label} ({n})
                  </button>
                </form>
              );
            },
          )}
        </div>
      </div>
      <div className="mt-2 max-h-[480px] overflow-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="text-muted">
              {[
                "Person",
                "Email",
                "Delivered",
                "Opened",
                "Clicked",
                "Joined",
                "App",
                "Member",
              ].map((h) => (
                <th key={h} className="py-1 pr-3 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(0, SHOWN).map((r) => (
              <tr key={r.contactId} className="border-t border-line align-top">
                <td className="py-1.5 pr-3">
                  <Link
                    href={`/admin/leads/${r.contactId}`}
                    className="font-bold text-brand underline"
                  >
                    {r.name}
                  </Link>
                  <div className="text-muted">{r.email}</div>
                </td>
                <td className="pr-3">
                  {r.status === "sent" ? `Sent ${day(r.sentAt)}` : null}
                  {r.status === "pending" ? "Waiting" : null}
                  {r.status === "failed" ? "Failed" : null}
                  {r.status === "skipped" ? "Skipped" : null}
                  {r.note ? <div className="text-muted">{r.note}</div> : null}
                </td>
                <td className="pr-3">
                  {r.bounced ? "Bounced" : r.complained ? "Spam" : mark(r.delivered)}
                </td>
                <td className="pr-3">{mark(r.opened)}</td>
                <td className="pr-3">{mark(r.clicked)}</td>
                <td className="pr-3">{mark(r.joined)}</td>
                <td className="pr-3">{mark(r.app)}</td>
                <td>{r.member === "paid" ? "Paying" : r.member ? "Given" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length > SHOWN ? (
          <p className="py-2 text-xs text-muted">
            Showing the first {SHOWN} of {list.length}.
          </p>
        ) : null}
        {!list.length ? (
          <p className="py-2 text-xs text-muted">Nobody here yet.</p>
        ) : null}
      </div>
    </Panel>
  );
}
