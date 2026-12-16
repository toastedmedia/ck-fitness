import type { Metadata } from "next";
import Link from "next/link";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { SUPPORT, requireStaff } from "@/lib/admin";
import { groupSupport } from "@ck/core";
import { updateSupportRequest } from "../actions";

export const metadata: Metadata = { title: "Support" };

const TOPIC: Record<string, string> = {
  help: "General help",
  coaching: "Coaching",
  billing: "Membership",
  other: "Something else",
};
const AV = ["#5B4BD6", "#D9578A", "#2F8A4E", "#2E7FC0", "#C79A3B", "#D9772A"];
const avColor = (id: string) =>
  AV[[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AV.length];

const GROUPS = [
  ["waiting", "Waiting for a reply", "#D9578A"],
  ["open", "Open", "#D9772A"],
  ["in_progress", "In progress", "#2E7FC0"],
  ["resolved", "Resolved", "#2F8A4E"],
  ["all", "Everything", "#141B36"],
] as const;

export default async function AdminSupport({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; all?: string; st?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(SUPPORT);
  // Old links: ?all=1 shows everything; the default shows everything not resolved.
  const st: string = GROUPS.some(([k]) => k === sp.st)
    ? (sp.st as string)
    : sp.all
      ? "all"
      : "waiting";

  let q = db
    .from("support_requests")
    .select(
      "id,user_id,category,message,status,staff_reply,created_at,profiles(first_name,last_name,email)",
    )
    .order("created_at", { ascending: false })
    .limit(50);
  if (st === "waiting") q = q.neq("status", "resolved");
  else if (st !== "all") q = q.eq("status", st);

  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const head = () =>
    db.from("support_requests").select("id", { count: "exact", head: true });
  const [{ data }, rOpen, rProgress, rResolved, rAll, rWeek, rCoaching] =
    await Promise.all([
      q,
      head().eq("status", "open"),
      head().eq("status", "in_progress"),
      head().eq("status", "resolved"),
      head(),
      head().gte("created_at", weekAgo),
      head().eq("category", "coaching").neq("status", "resolved"),
    ]);
  const nOpen = rOpen.count ?? 0;
  const nProgress = rProgress.count ?? 0;
  const nResolved = rResolved.count ?? 0;
  const groupCount: Record<string, number> = {
    waiting: nOpen + nProgress,
    open: nOpen,
    in_progress: nProgress,
    resolved: nResolved,
    all: rAll.count ?? 0,
  };

  type T = {
    id: string;
    user_id: string;
    category: string;
    message: string;
    status: string;
    staff_reply: string | null;
    created_at: string;
    profiles: { first_name: string; last_name: string; email: string } | null;
  };
  const rows = groupSupport((data ?? []) as unknown as T[]);
  const when = (d: string) =>
    new Date(d).toLocaleString("en-CA", {
      timeZone: "America/Vancouver",
      dateStyle: "medium",
      timeStyle: "short",
    });

  return (
    <>
      <H1 sub="Questions members send from the app. Reply here and they get a note in the app.">
        Support requests
      </H1>
      {sp.saved ? <Flash>Saved.</Flash> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#D9578A"
          label="Waiting for a reply"
          value={nOpen + nProgress}
          note={
            <span className="text-muted">
              {nOpen} new · {nProgress} in progress
            </span>
          }
          href="/admin/support"
        />
        <StatCard
          icon={STAT_ICONS.users}
          color="#C79A3B"
          label="Coaching questions open"
          value={rCoaching.count ?? 0}
          note={<span className="text-muted">People asking about coaching</span>}
          href="/admin/support"
        />
        <StatCard
          icon={STAT_ICONS.mail}
          color="#2E7FC0"
          label="New in the last 7 days"
          value={rWeek.count ?? 0}
          href="/admin/support?st=all"
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#2F8A4E"
          label="Resolved"
          value={nResolved}
          note={<span className="text-muted">All time</span>}
          href="/admin/support?st=resolved"
        />
      </div>

      <nav aria-label="Show" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {GROUPS.map(([k, l, color]) => {
          const on = st === k;
          return (
            <Link
              key={k}
              href={k === "waiting" ? "/admin/support" : `/admin/support?st=${k}`}
              aria-current={on ? "page" : undefined}
              className={`rounded-2xl p-3 ring-1 transition ${on ? "text-white shadow-[0_6px_18px_rgba(20,27,54,0.18)] ring-transparent" : "bg-white ring-[#eef0f5] hover:ring-line"}`}
              style={on ? { background: color } : undefined}
            >
              <span
                className="block font-display text-2xl leading-none"
                style={on ? undefined : { color }}
              >
                {groupCount[k] ?? 0}
              </span>
              <span className={`mt-1 block text-xs font-bold ${on ? "" : "text-muted"}`}>
                {l}
              </span>
            </Link>
          );
        })}
      </nav>

      {rows.map((t) => {
        const name =
          `${t.profiles?.first_name ?? ""} ${t.profiles?.last_name ?? ""}`.trim() ||
          "Member";
        return (
          <Panel key={t.id}>
            <div className="flex flex-wrap items-start gap-3">
              <span
                className="grid size-10 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
                style={{ background: avColor(t.user_id) }}
                aria-hidden="true"
              >
                {(
                  (t.profiles?.first_name ?? "?").charAt(0) +
                  (t.profiles?.last_name ?? "").charAt(0)
                ).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/admin/users/${t.user_id}`}
                  className="font-bold text-brand hover:underline"
                >
                  {name}
                </Link>
                <span className="block truncate text-xs text-muted">
                  {t.profiles?.email} · {when(t.created_at)}
                </span>
                {t.ids.length > 1 ? (
                  <span className="mt-1 block text-xs font-bold text-danger">
                    Sent {t.ids.length} times ({t.sentAt.map((d) => when(d)).join(", ")}).
                    One reply answers all of them.
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {t.ids.length > 1 ? (
                  <Status tone="bad">{t.ids.length} times</Status>
                ) : null}
                <Status tone={t.category === "coaching" ? "warn" : "mute"}>
                  {TOPIC[t.category] ?? t.category}
                </Status>
                <Status
                  tone={
                    t.status === "resolved"
                      ? "ok"
                      : t.status === "in_progress"
                        ? "warn"
                        : "bad"
                  }
                >
                  {t.status === "in_progress"
                    ? "In progress"
                    : t.status === "resolved"
                      ? "Resolved"
                      : "Open"}
                </Status>
              </div>
            </div>
            <p className="mt-3 whitespace-pre-line rounded-xl bg-page p-3 text-sm">
              {t.message}
            </p>
            {t.staff_reply ? (
              <p className="mt-2 rounded-xl border-l-4 border-success bg-success-soft p-3 text-sm">
                <b className="block text-xs text-success">Our reply</b>
                {t.staff_reply}
              </p>
            ) : null}
            <form
              action={updateSupportRequest.bind(null, t.ids.join(","))}
              className="mt-3 grid gap-2 md:grid-cols-[1fr_auto]"
            >
              <textarea
                name="reply"
                rows={2}
                maxLength={2000}
                placeholder="Write a reply (the member is notified in the app)"
                aria-label={`Reply to ${name}`}
                className={`${aInput} py-2`}
              />
              <div className="flex flex-col gap-2">
                <select
                  name="status"
                  defaultValue={t.status}
                  aria-label="Status"
                  className={aInput}
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="resolved">Resolved</option>
                </select>
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" name="assign" className="size-4 accent-brand" />
                  Assign to me
                </label>
                <ABtn variant="primary">Save</ABtn>
              </div>
            </form>
          </Panel>
        );
      })}
      {rows.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">No requests here. Nice and quiet.</p>
        </Panel>
      ) : null}
    </>
  );
}
