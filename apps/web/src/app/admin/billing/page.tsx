import type { Metadata } from "next";
import Link from "next/link";
import { MEMBERSHIP_OFFER, money, memberKind, resolveMembership } from "@ck/core";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { H1, Panel, Status, Table, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { listInvoices, listLiveSubscriptions, membershipRevenue } from "@/lib/stripe";
import { cancelSubscriptionAction } from "../actions";
import { Flash } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Payments" };

type M = {
  user_id: string;
  provider: string;
  entitlement: string;
  status: string;
  period_end: string | null;
  cancel_at_period_end: boolean;
  provider_customer_id: string | null;
  manual_kind?: string | null;
  manual_monthly?: number | null;
  profiles: { first_name: string; last_name: string; email: string } | null;
};

/** Every paid subscription at a glance, plus recent Stripe invoices. */
export default async function AdminBilling({
  searchParams,
}: {
  searchParams: Promise<{ f?: string; cancel?: string; who?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [{ data: rows }, revenue, onboarded] = await Promise.all([
    db
      .from("memberships")
      // "*" so the page still opens before SQL 0052 (manual_kind) is in.
      .select("*,profiles(first_name,last_name,email)")
      .order("period_end", { ascending: true }),
    membershipRevenue(),
    db
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("onboarding_complete", true),
  ]);
  const all = ((rows ?? []) as unknown as M[]).map((m) => ({
    ...m,
    r: resolveMembership(m),
  }));
  const active = all.filter((m) => m.r.state === "active");
  const kind = (m: M) => memberKind(m);
  // Paying = Stripe (incl. the 3-day grace); complimentary = given free by staff; test = not counted.
  const grace = all.filter((m) => m.r.state === "grace");
  const stripePaying = [...active, ...grace].filter((m) => kind(m) === "paying");
  const comp = active.filter((m) => kind(m) === "complimentary");
  const tests = active.filter((m) => kind(m) === "test");
  const members = stripePaying.length + comp.length;
  // Paid in cash or e-transfer: given by hand, counted as paying, with the amount staff entered.
  const cash = stripePaying.filter((m) => m.provider === "manual");
  const cashMonthly = cash.reduce((t, m) => t + Number(m.manual_monthly ?? 0), 0);
  const monthlyTotal = (revenue?.monthly ?? 0) + cashMonthly;
  const paying = active.filter((m) => kind(m) !== "test");
  const cancelling = paying.filter((m) => m.r.cancelling);
  const free = Math.max((onboarded.count ?? 0) - members - tests.length, 0);
  const [invoices, live] = await Promise.all([
    listInvoices({ limit: 15 }),
    listLiveSubscriptions().catch(() => null),
  ]);
  const who = (m: M) =>
    `${m.profiles?.first_name ?? ""} ${m.profiles?.last_name ?? ""}`.trim() ||
    "(no name)";
  const ended = all.filter((m) => m.r.state !== "active" && m.r.state !== "grace");
  const GROUPS: [string, string, string, typeof all][] = [
    ["all", "All memberships", "#141B36", all],
    ["paying", "Paying", "#2F8A4E", stripePaying],
    ["manual", "Complimentary", "#5B4BD6", comp],
    ["problem", "Payment problem", "#D9578A", grace],
    ["cancelling", "Cancelling", "#D9772A", cancelling],
    ["test", "Test accounts", "#8a90a6", tests],
    ["ended", "Ended", "#b4b8c6", ended],
  ];
  const group = GROUPS.find((g) => g[0] === sp.f) ?? GROUPS[0];
  const filter = group[0];
  const shown = group[3];
  const unpaid = (invoices ?? []).filter(
    (i) => i.status === "open" || i.status === "uncollectible",
  ).length;

  return (
    <>
      <H1
        sub="Who is a member, who pays through Stripe, and any payment that needs a look. Refunds and invoice changes are made in Stripe."
        right={
          <a
            className="inline-flex min-h-10 items-center rounded-xl border border-[#dfe3ec] bg-white px-4 text-xs font-bold text-brand shadow-sm hover:border-brand/40"
            href="https://dashboard.stripe.com/subscriptions"
            target="_blank"
            rel="noreferrer"
          >
            Open Stripe
          </a>
        }
      >
        Payments
      </H1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          icon={STAT_ICONS.users}
          color="#2F8A4E"
          label="Members"
          value={members}
          note={
            <span className="text-muted">
              {stripePaying.length} paying, {comp.length} complimentary
              {tests.length ? ` (${tests.length} test not counted)` : ""}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#C79A3B"
          label="Monthly revenue"
          value={
            revenue || cash.length ? `$${monthlyTotal.toLocaleString("en-CA")}` : "–"
          }
          note={
            <span className="text-muted">
              {revenue
                ? `before GST: ${revenue.intro} at ${money(MEMBERSHIP_OFFER.introMonthly)}, ${revenue.regular} at ${money(MEMBERSHIP_OFFER.monthly)} by card${cash.length ? `, ${cash.length} in cash ($${cashMonthly})` : ""}. Complimentary = $0`
                : "Stripe not connected"}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.stop}
          color="#D9578A"
          label="Payment problems"
          value={grace.length}
          href="/admin/billing?f=problem"
          note={
            <span className={grace.length ? "text-danger" : "text-muted"}>
              {grace.length ? "card failed, in the 3-day grace" : "none right now"}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.out}
          color="#D9772A"
          label="Cancelling"
          value={cancelling.length}
          href="/admin/billing?f=cancelling"
          note={<span className="text-muted">access ends at the period end</span>}
        />
        <StatCard
          icon={STAT_ICONS.user}
          color="#2E7FC0"
          label="Free members"
          value={free}
          note={<span className="text-muted">finished sign-up, no membership</span>}
        />
      </div>
      {unpaid ? (
        <p className="rounded-xl border-l-4 border-danger bg-[#fbeceb] p-3 text-sm font-semibold text-danger">
          {unpaid} of the last {invoices?.length ?? 0} invoices are not paid yet. See
          Recent invoices below.
        </p>
      ) : null}

      <nav
        aria-label="Membership groups"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
      >
        {GROUPS.map(([k, l, color, list]) => {
          const on = filter === k;
          return (
            <Link
              key={k}
              href={k === "all" ? "/admin/billing" : `/admin/billing?f=${k}`}
              aria-current={on ? "page" : undefined}
              className={`rounded-2xl p-3 ring-1 transition ${on ? "text-white shadow-[0_6px_18px_rgba(20,27,54,0.18)] ring-transparent" : "bg-white ring-[#eef0f5] hover:ring-line"}`}
              style={on ? { background: color } : undefined}
            >
              <span
                className="block font-display text-2xl leading-none"
                style={on ? undefined : { color }}
              >
                {list.length}
              </span>
              <span className={`mt-1 block text-xs font-bold ${on ? "" : "text-muted"}`}>
                {l}
              </span>
            </Link>
          );
        })}
      </nav>

      <Panel title={group[1]}>
        <Table head={["Member", "Plan", "Status", "Renews or ends", "Via", ""]}>
          {shown.map((m) => (
            <tr key={m.user_id}>
              <td className={td}>
                <Link
                  href={`/admin/users/${m.user_id}`}
                  className="font-bold text-brand underline"
                >
                  {who(m)}
                </Link>
                <span className="block text-xs text-muted">{m.profiles?.email}</span>
              </td>
              <td className={td}>
                {m.entitlement === "ck_premium" ? "Premium" : "Member"}
              </td>
              <td className={td}>
                <Status
                  tone={
                    m.r.state === "active"
                      ? m.r.cancelling
                        ? "warn"
                        : "ok"
                      : m.r.state === "grace"
                        ? "warn"
                        : "mute"
                  }
                >
                  {m.r.state === "active" && m.r.cancelling
                    ? "Cancelling"
                    : m.r.state === "grace"
                      ? "Payment problem"
                      : m.r.state}
                </Status>
              </td>
              <td className={td}>
                {m.period_end
                  ? new Date(m.period_end).toLocaleDateString("en-CA", {
                      timeZone: "America/Vancouver",
                    })
                  : "-"}
              </td>
              <td className={td}>
                {m.provider === "stripe"
                  ? "Card (Stripe)"
                  : m.provider === "manual"
                    ? kind(m) === "test"
                      ? "Test account (not counted)"
                      : kind(m) === "paying"
                        ? `Cash or e-transfer ($${Number(m.manual_monthly ?? 0)}/month)`
                        : "Complimentary ($0)"
                    : m.provider}
              </td>
              <td className={td}>
                {m.provider_customer_id ? (
                  <a
                    className="font-bold text-brand underline"
                    href={`https://dashboard.stripe.com/customers/${m.provider_customer_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Stripe
                  </a>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
        {shown.length === 0 ? (
          <p className="py-3 text-sm text-muted">Nobody in this group.</p>
        ) : null}
      </Panel>

      {sp.cancel === "end" ? (
        <Flash>
          Cancelled for {sp.who}: no more charges; access stays until the paid month ends.
        </Flash>
      ) : sp.cancel === "now" ? (
        <Flash>
          Cancelled now for {sp.who}: no more charges and member access has ended.
        </Flash>
      ) : sp.cancel ? (
        <Flash bad>
          That cancellation did not go through. Try again or cancel it in Stripe.
        </Flash>
      ) : null}
      {live ? (
        <Panel title={`Stripe subscriptions that can still charge (${live.length})`}>
          <Table head={["Customer", "Status", "Next charge or end", ""]}>
            {live.map((s) => {
              const who = s.name || s.email || s.customerId;
              const date = s.periodEnd
                ? new Date(s.periodEnd * 1000).toLocaleDateString("en-CA", {
                    timeZone: "America/Vancouver",
                  })
                : "-";
              return (
                <tr key={s.id}>
                  <td className={td}>
                    <span className="font-bold">{s.name || "(no name)"}</span>
                    <span className="block text-xs text-muted">{s.email}</span>
                  </td>
                  <td className={td}>
                    <Status
                      tone={
                        s.cancelAtPeriodEnd
                          ? "warn"
                          : s.status === "active" || s.status === "trialing"
                            ? "ok"
                            : "warn"
                      }
                    >
                      {s.cancelAtPeriodEnd
                        ? "Cancelling"
                        : s.status === "past_due"
                          ? "Payment problem"
                          : s.status}
                    </Status>
                  </td>
                  <td className={td}>{s.cancelAtPeriodEnd ? `Ends ${date}` : date}</td>
                  <td className={td}>
                    <details>
                      <summary className="cursor-pointer text-xs font-bold text-danger">
                        Cancel…
                      </summary>
                      <form
                        action={cancelSubscriptionAction}
                        className="mt-2 flex flex-col gap-2"
                      >
                        <input type="hidden" name="sub" value={s.id} />
                        <input type="hidden" name="who" value={who} />
                        {s.cancelAtPeriodEnd ? null : (
                          <button
                            name="mode"
                            value="end"
                            className="min-h-9 rounded-xl border-2 border-line px-3 text-xs font-bold text-brand"
                          >
                            At the end of the paid month ({date})
                          </button>
                        )}
                        <button
                          name="mode"
                          value="now"
                          className="min-h-9 rounded-xl border-2 border-danger px-3 text-xs font-bold text-danger"
                        >
                          Right now (access ends today)
                        </button>
                        <span className="text-[11px] text-muted">
                          No refund is made here; refunds are done in Stripe.
                        </span>
                      </form>
                    </details>
                  </td>
                </tr>
              );
            })}
          </Table>
          {live.length === 0 ? (
            <p className="py-3 text-sm text-muted">No active subscriptions.</p>
          ) : null}
        </Panel>
      ) : null}

      <Panel title="Recent invoices">
        {invoices === null ? (
          <p className="text-sm text-muted">
            Stripe is not connected yet. Once the Stripe keys are added, the latest
            invoices appear here. Refunds and invoice changes are made in the Stripe
            dashboard.
          </p>
        ) : invoices.length === 0 ? (
          <p className="text-sm text-muted">No invoices yet.</p>
        ) : (
          <Table head={["Date", "Invoice", "Customer", "Amount", "Status", ""]}>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td className={td}>
                  {new Date(i.created).toLocaleDateString("en-CA", {
                    timeZone: "America/Vancouver",
                  })}
                </td>
                <td className={td}>{i.number ?? i.id.slice(-8)}</td>
                <td className={td}>{i.customerEmail ?? "-"}</td>
                <td className={td}>
                  ${i.amount.toFixed(2)} {i.currency}
                </td>
                <td className={td}>
                  <Status
                    tone={
                      i.status === "paid" ? "ok" : i.status === "open" ? "warn" : "mute"
                    }
                  >
                    {i.status}
                  </Status>
                </td>
                <td className={td}>
                  {i.hostedUrl ? (
                    <a
                      className="font-bold text-brand underline"
                      href={i.hostedUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View
                    </a>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </>
  );
}
