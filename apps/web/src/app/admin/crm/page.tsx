import type { Metadata } from "next";
import Link from "next/link";
import { crmConfigured } from "@/lib/crm";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import {
  ABtn,
  Flash,
  H1,
  Panel,
  Status,
  Table,
  chipCls,
  td,
} from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { retryCrmEvent, runCrmNow } from "../actions";

export const metadata: Metadata = { title: "CRM sync" };

export default async function AdminCrm({
  searchParams,
}: {
  searchParams: Promise<{ ran?: string; retried?: string; s?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const { data } = await db
    .from("crm_sync_events")
    .select(
      "id,event_type,status,attempts,last_error,created_at,sent_at,profiles(first_name,last_name)",
    )
    .order("created_at", { ascending: false })
    .limit(50);
  type E = {
    id: string;
    event_type: string;
    status: string;
    attempts: number;
    last_error: string | null;
    created_at: string;
    profiles: { first_name: string; last_name: string } | null;
  };
  const all = (data ?? []) as unknown as E[];
  const pending = all.filter((r) => r.status !== "sent").length;
  const sent = all.filter((r) => r.status === "sent").length;
  const failed = all.filter((r) => r.status === "failed").length;
  const waiting = pending - failed;
  const FILTERS: [string, string, number][] = [
    ["all", "All", all.length],
    ["sent", "Sent", sent],
    ["waiting", "Waiting", waiting],
    ["failed", "Failed", failed],
  ];
  const filter = FILTERS.some((f) => f[0] === sp.s) ? sp.s! : "all";
  const rows = all.filter((r) =>
    filter === "all"
      ? true
      : filter === "sent"
        ? r.status === "sent"
        : filter === "failed"
          ? r.status === "failed"
          : r.status !== "sent" && r.status !== "failed",
  );
  const connected = crmConfigured();
  return (
    <>
      <H1
        sub="Sends sign-up and membership events to the Toasted Media CRM. Health details are never sent."
        right={
          <form action={runCrmNow}>
            <ABtn variant="primary">Run sync now</ABtn>
          </form>
        }
      >
        Toasted Media CRM sync
      </H1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon={STAT_ICONS.bolt}
          color={connected ? "#2F8A4E" : "#D9772A"}
          label="Connection"
          value={connected ? "Connected" : "Not set"}
          note={
            <span className="text-muted">
              {connected ? "events send on their own" : "events wait safely"}
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.send}
          color="#2E7FC0"
          label="Sent"
          value={sent}
          note={<span className="text-muted">of the latest {all.length}</span>}
          href="/admin/crm?s=sent"
        />
        <StatCard
          icon={STAT_ICONS.clock}
          color="#C79A3B"
          label="Waiting"
          value={waiting}
          note={<span className="text-muted">go out with the next sync</span>}
          href="/admin/crm?s=waiting"
        />
        <StatCard
          icon={STAT_ICONS.stop}
          color="#D9578A"
          label="Failed"
          value={failed}
          note={
            <span className={failed ? "text-danger" : "text-muted"}>
              {failed ? "press Retry on each" : "none"}
            </span>
          }
          href="/admin/crm?s=failed"
        />
      </div>
      {!connected ? (
        <Flash bad>
          CRM connection details are not set yet. Events are queued safely and will send
          once TOASTED_CRM_* settings are added.
        </Flash>
      ) : null}
      {sp.ran ? (
        <Flash>
          {sp.ran === "skipped"
            ? "Sync skipped: CRM is not configured."
            : `Sync finished. Sent ${sp.ran.split("-")[0]}, failed ${sp.ran.split("-")[1]}.`}
        </Flash>
      ) : null}
      {sp.retried ? <Flash>Queued for retry.</Flash> : null}
      <Panel title={`Latest events (${pending} waiting or failed)`}>
        <nav aria-label="Filter events" className="mb-3 flex flex-wrap gap-2">
          {FILTERS.map(([k, l, n]) => (
            <Link
              key={k}
              href={k === "all" ? "/admin/crm" : `/admin/crm?s=${k}`}
              aria-current={filter === k ? "page" : undefined}
              className={chipCls(filter === k)}
            >
              {l} <span className="opacity-70">{n}</span>
            </Link>
          ))}
        </nav>
        <Table head={["When", "Event", "Member", "Status", "Detail", ""]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={td}>
                {new Date(r.created_at).toLocaleString("en-CA", {
                  timeZone: "America/Vancouver",
                })}
              </td>
              <td className={td}>
                <code>{r.event_type}</code>
              </td>
              <td className={td}>
                {r.profiles?.first_name} {r.profiles?.last_name}
              </td>
              <td className={td}>
                <Status
                  tone={
                    r.status === "sent" ? "ok" : r.status === "failed" ? "bad" : "warn"
                  }
                >
                  {r.status}
                </Status>
              </td>
              <td className={td}>
                <span className="text-xs text-muted">
                  {r.last_error ?? (r.attempts ? `${r.attempts} attempt(s)` : "")}
                </span>
              </td>
              <td className={td}>
                {r.status === "failed" ? (
                  <form action={retryCrmEvent.bind(null, r.id)}>
                    <ABtn variant="ghost">Retry</ABtn>
                  </form>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
        {rows.length === 0 ? (
          <p className="py-3 text-sm text-muted">
            {all.length ? "No events in this group." : "No events yet."}
          </p>
        ) : null}
        <p className="mt-2 text-xs text-muted">
          Only lifecycle events are sent. Weight, measurements and health answers are
          never sent.
        </p>
      </Panel>
    </>
  );
}
