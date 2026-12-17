import { personName } from "@ck/core";
import type { Metadata } from "next";
import Link from "next/link";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { H1, Panel, Table, chipCls, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";

export const metadata: Metadata = { title: "Audit log" };

const AREA: Record<string, string> = {
  member: "Members",
  members: "Members",
  program: "Trainings",
  section: "Trainings",
  lesson: "Trainings",
  announcement: "Messages",
  crm: "Leads",
  coach: "Ask Coach",
  settings: "Settings",
};
const area = (action: string) => {
  const p = action.split(".")[0];
  return AREA[p] ?? p.charAt(0).toUpperCase() + p.slice(1).replace(/_/g, " ");
};

export default async function AdminAudit({
  searchParams,
}: {
  searchParams: Promise<{ a?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ data }, today, week] = await Promise.all([
    db
      .from("admin_audit_log")
      .select("id,action,target,details,created_at,actor_id")
      .order("created_at", { ascending: false })
      .limit(300),
    db
      .from("admin_audit_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", dayAgo),
    db
      .from("admin_audit_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", weekAgo),
  ]);
  const loaded = (data ?? []) as {
    id: string;
    action: string;
    target: string | null;
    details: Record<string, unknown>;
    created_at: string;
    actor_id: string | null;
  }[];
  const areas = new Map<string, number>();
  for (const r of loaded) areas.set(area(r.action), (areas.get(area(r.action)) ?? 0) + 1);
  const chosen = sp.a && areas.has(sp.a) ? sp.a : null;
  const rows = (chosen ? loaded.filter((r) => area(r.action) === chosen) : loaded).slice(
    0,
    100,
  );
  const ids = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))] as string[];
  const { data: actors } = ids.length
    ? await db.from("profiles").select("user_id,first_name,last_name").in("user_id", ids)
    : { data: [] };
  const name = new Map(
    ((actors ?? []) as { user_id: string; first_name: string; last_name: string }[]).map(
      (a) => [a.user_id, personName(a).trim()],
    ),
  );
  const staffCount = new Set(loaded.map((r) => r.actor_id).filter(Boolean)).size;
  const top = [...areas.entries()].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <H1 sub="Every sensitive action staff take, newest first. Use it to check who changed what, and when.">
        Audit log
      </H1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon={STAT_ICONS.clock}
          color="#2E7FC0"
          label="Last 24 hours"
          value={today.count ?? 0}
          note={<span className="text-muted">actions recorded</span>}
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#5B4BD6"
          label="Last 7 days"
          value={week.count ?? 0}
          note={<span className="text-muted">actions recorded</span>}
        />
        <StatCard
          icon={STAT_ICONS.users}
          color="#2F8A4E"
          label="Staff in this list"
          value={staffCount}
          note={<span className="text-muted">people who made a change</span>}
        />
        <StatCard
          icon={STAT_ICONS.open}
          color="#C79A3B"
          label="Busiest area"
          value={<span className="text-xl">{top[0]?.[0] ?? "–"}</span>}
          note={<span className="text-muted">{top[0]?.[1] ?? 0} recent actions</span>}
        />
      </div>
      <Panel>
        {top.length > 1 ? (
          <nav aria-label="Filter by area" className="mb-3 flex flex-wrap gap-2">
            <Link
              href="/admin/audit"
              aria-current={chosen ? undefined : "page"}
              className={chipCls(!chosen)}
            >
              All
            </Link>
            {top.map(([k, n]) => (
              <Link
                key={k}
                href={`/admin/audit?a=${encodeURIComponent(k)}`}
                aria-current={chosen === k ? "page" : undefined}
                className={chipCls(chosen === k)}
              >
                {k} <span className="opacity-70">{n}</span>
              </Link>
            ))}
          </nav>
        ) : null}
        <Table head={["When", "Who", "What", "Target", "Details"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={td}>
                {new Date(r.created_at).toLocaleString("en-CA", {
                  timeZone: "America/Vancouver",
                })}
              </td>
              <td className={td}>{(r.actor_id && name.get(r.actor_id)) || "-"}</td>
              <td className={td}>
                <span className="block text-xs font-bold text-muted">
                  {area(r.action)}
                </span>
                <code>{r.action}</code>
              </td>
              <td className={td}>
                <span className="text-xs text-muted">{r.target?.slice(0, 8)}</span>
              </td>
              <td className={td}>
                <span className="text-xs text-muted">
                  {JSON.stringify(r.details).slice(0, 80)}
                </span>
              </td>
            </tr>
          ))}
        </Table>
        {rows.length === 0 ? (
          <p className="py-3 text-sm text-muted">No changes recorded yet.</p>
        ) : null}
      </Panel>
    </>
  );
}
