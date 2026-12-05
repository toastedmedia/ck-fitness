import type { Metadata } from "next";
import Link from "next/link";
import { resolveMembership } from "@ck/core";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { H1, Panel, Status, Table, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { listInvoices } from "@/lib/stripe";

export const metadata: Metadata = { title: "Payments" };

type M = {
  user_id: string;
  provider: string;
  entitlement: string;
  status: string;
  period_end: string | null;
  cancel_at_period_end: boolean;
  provider_customer_id: string | null;
  profiles: { first_name: string; last_name: string; email: string } | null;
};

/** Every paid subscription at a glance, plus recent Stripe invoices. */
export default async function AdminBilling({
  searchParams,
}: {
  searchParams: Promise<{ f?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [{ data: rows }, { data: price }, onboarded] = await Promise.all([
    db
      .from("memberships")
      .select(
        "user_id,provider,entitlement,status,period_end,cancel_at_period_end,provider_customer_id,profiles(first_name,last_name,email)",
      )
      .order("period_end", { ascending: true }),
    db
      .from("app_settings")
      .select("value")
      .eq("key", "membership_price_amount")
      .maybeSingle(),
    db
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("onboarding_complete", true),
  ]);
  const all = ((rows ?? []) as unknown as M[]).map((m) => ({
    ...m,
    r: resolveMembership(m),
  }));
  const paying = all.filter((m) => m.r.state === "active");
  const stripePaying = paying.filter((m) => m.provider === "stripe");
  const grace = all.filter((m) => m.r.state === "grace");
  const cancelling = paying.filter((m) => m.r.cancelling);
  const amount = typeof price?.value === "number" ? price.value : 29.99;
  const free = Math.max((onboarded.count ?? 0) - paying.length - grace.length, 0);
  const invoices = await listInvoices({ limit: 15 });
  const who = (m: M) =>
    `${m.profiles?.first_name ?? ""} ${m.profiles?.last_name ?? ""}`.trim() ||
    "(no name)";
  const manual = all.filter((m) => m.provider === "manual" && m.r.state === "active");
  const ended = all.filter((m) => m.r.state !== "active" && m.r.state !== "grace");
  const GROUPS: [string, string, string, typeof all][] = [
    ["all", "All memberships", "#141B36", all],
    ["paying", "Active", "#2F8A4E", paying],
    ["problem", "Payment problem", "#D9578A", grace],
    ["cancelling", "Cancelling", "#D9772A", cancelling],
    ["manual", "Given by hand", "#5B4BD6", manual],
    ["ended", "Ended", "#8a90a6", ended],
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
          label="Active members"
          value={paying.length}
          note={
            <span className="text-muted">
              {stripePaying.length} pay by card, {manual.length} given by hand
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#C79A3B"
          label="Monthly revenue (estimate)"
          value={`$${(stripePaying.length * amount).toFixed(0)}`}
          note={<span className="text-muted">card members x ${amount} a month</span>}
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
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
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
                    ? "Given by hand"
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
