import type { Metadata } from "next";
import Link from "next/link";
import { leadEmailable, sourceLabel } from "@ck/core";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { Panel, Status, Table, aInput, chipCls, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { readAll } from "@/lib/leads";
import { leadSends } from "@/lib/email/stats";

export const metadata: Metadata = { title: "Subscribers" };

type Person = {
  key: string;
  name: string;
  email: string;
  kind: "lead" | "app" | "both";
  href: string;
  source: string;
  tags: string[];
  canEmail: boolean;
  unsub: boolean;
  bounced: boolean;
  sent: number;
  opened: number;
  clicked: number;
  lastOpen: string | null;
  added: string;
};

const GROUPS = [
  ["all", "Everyone", "#141B36"],
  ["lead", "Leads", "#2E7FC0"],
  ["app", "App members", "#5B4BD6"],
  ["ok", "Can be emailed", "#2F8A4E"],
  ["unsub", "Unsubscribed", "#D9578A"],
  ["bounced", "Bounced", "#D9772A"],
] as const;

const AV = ["#5B4BD6", "#D9578A", "#2F8A4E", "#2E7FC0", "#C79A3B", "#D9772A"];

/** Everyone you can email (leads and app members) in one list, with their email activity. */
export default async function Subscribers({
  searchParams,
}: {
  searchParams: Promise<{ g?: string; q?: string; tag?: string; act?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [contacts, links, tagRows, profiles, prefs, sends] = await Promise.all([
    readAll<{
      id: string;
      user_id: string | null;
      first_name: string;
      last_name: string;
      email: string | null;
      source: string;
      email_consent_at: string | null;
      implied_consent_until: string | null;
      unsubscribed_at: string | null;
      created_at: string;
    }>((x, y) =>
      db
        .from("crm_contacts")
        .select(
          "id,user_id,first_name,last_name,email,source,email_consent_at,implied_consent_until,unsubscribed_at,created_at",
        )
        .range(x, y),
    ),
    readAll<{ contact_id: string; tag_id: string }>((x, y) =>
      db.from("crm_contact_tags").select("contact_id,tag_id").range(x, y),
    ),
    db.from("member_tags").select("id,name").order("name"),
    readAll<{
      user_id: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
      created_at: string;
    }>((x, y) =>
      db
        .from("profiles")
        .select("user_id,first_name,last_name,email,created_at")
        .range(x, y),
    ),
    readAll<{
      user_id: string;
      email: boolean;
      new_content: boolean;
      marketing: boolean;
    }>((x, y) =>
      db
        .from("notification_preferences")
        .select("user_id,email,new_content,marketing")
        .range(x, y),
    ),
    leadSends(db),
  ]);
  const tagName = new Map(
    ((tagRows.data ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]),
  );
  const tagsOf = new Map<string, string[]>();
  for (const l of links.rows)
    tagsOf.set(l.contact_id, [
      ...(tagsOf.get(l.contact_id) ?? []),
      tagName.get(l.tag_id) ?? "",
    ]);
  const pref = new Map(prefs.rows.map((p) => [p.user_id, p]));
  const act = new Map<
    string,
    {
      sent: number;
      opened: number;
      clicked: number;
      bounced: boolean;
      lastOpen: string | null;
    }
  >();
  for (const s of sends) {
    const a = act.get(s.contact_id) ?? {
      sent: 0,
      opened: 0,
      clicked: 0,
      bounced: false,
      lastOpen: null,
    };
    if (s.status === "sent") a.sent++;
    if (s.opened_at) {
      a.opened++;
      if (!a.lastOpen || s.opened_at > a.lastOpen) a.lastOpen = s.opened_at;
    }
    if (s.clicked_at) a.clicked++;
    if (s.bounced_at) a.bounced = true;
    act.set(s.contact_id, a);
  }
  const byEmail = new Map(
    profiles.rows.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]),
  );
  const byId = new Map(profiles.rows.map((p) => [p.user_id, p]));
  const covered = new Set<string>();
  const people: Person[] = contacts.rows.map((c) => {
    const prof =
      (c.user_id ? byId.get(c.user_id) : null) ??
      byEmail.get((c.email ?? "").toLowerCase());
    if (prof) covered.add(prof.user_id);
    const a = act.get(c.id);
    const p = prof ? pref.get(prof.user_id) : null;
    const memberOff = p ? !p.email : false;
    return {
      key: c.id,
      name: `${c.first_name} ${c.last_name}`.trim() || "(no name)",
      email: c.email ?? "",
      kind: prof ? "both" : "lead",
      href: `/admin/leads?lead=${c.id}`,
      source: sourceLabel(c.source),
      tags: tagsOf.get(c.id) ?? [],
      canEmail: leadEmailable(c) && !memberOff && !a?.bounced,
      unsub: Boolean(c.unsubscribed_at),
      bounced: Boolean(a?.bounced),
      sent: a?.sent ?? 0,
      opened: a?.opened ?? 0,
      clicked: a?.clicked ?? 0,
      lastOpen: a?.lastOpen ?? null,
      added: c.created_at,
    };
  });
  for (const p of profiles.rows) {
    if (covered.has(p.user_id)) continue;
    const pr = pref.get(p.user_id);
    people.push({
      key: p.user_id,
      name: `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || "(no name)",
      email: p.email ?? "",
      kind: "app",
      href: `/admin/users?p=${p.user_id}`,
      source: "App sign-up",
      tags: [],
      canEmail:
        Boolean(p.email) && (pr ? pr.email && (pr.new_content || pr.marketing) : true),
      unsub: pr ? !pr.email : false,
      bounced: false,
      sent: 0,
      opened: 0,
      clicked: 0,
      lastOpen: null,
      added: p.created_at,
    });
  }

  const g = GROUPS.some(([k]) => k === sp.g) ? sp.g! : "all";
  const inGroup = (p: Person, k: string) =>
    k === "lead"
      ? p.kind === "lead"
      : k === "app"
        ? p.kind !== "lead"
        : k === "ok"
          ? p.canEmail
          : k === "unsub"
            ? p.unsub
            : k === "bounced"
              ? p.bounced
              : true;
  const q = (sp.q ?? "").trim().toLowerCase();
  const tag = sp.tag ?? "";
  const tagLabel = tag ? tagName.get(tag) : "";
  const month = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const base = people.filter(
    (p) =>
      (!q || `${p.name} ${p.email}`.toLowerCase().includes(q)) &&
      (!tagLabel || p.tags.includes(tagLabel)) &&
      (sp.act === "opened"
        ? Boolean(p.lastOpen && p.lastOpen >= month)
        : sp.act === "never"
          ? p.sent > 0 && p.opened === 0
          : sp.act === "clicked"
            ? p.clicked > 0
            : true),
  );
  const rows = base
    .filter((p) => inGroup(p, g))
    .sort((a, b) => (a.added < b.added ? 1 : -1));
  const shown = rows.slice(0, 150);

  const sources = new Map<string, number>();
  for (const p of people) sources.set(p.source, (sources.get(p.source) ?? 0) + 1);
  const srcList = [...sources.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const srcTotal = srcList.reduce((n, s) => n + s[1], 0);
  let off = 0;
  const C = 2 * Math.PI * 54;
  const href = (extra: Record<string, string>) =>
    `/admin/emails/subscribers?${new URLSearchParams({ ...(g !== "all" ? { g } : {}), ...(q ? { q } : {}), ...(tag ? { tag } : {}), ...(sp.act ? { act: sp.act } : {}), ...extra })}`;

  return (
    <>
      <EmailHeader on="subscribers" />
      <nav
        aria-label="Groups"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
      >
        {GROUPS.map(([k, label, color]) => {
          const on = g === k;
          return (
            <Link
              key={k}
              href={href({ g: k })}
              aria-current={on ? "page" : undefined}
              className={`rounded-2xl p-3 ring-1 ${on ? "text-white shadow-[0_6px_18px_rgba(20,27,54,0.18)] ring-transparent" : "bg-white ring-[#eef0f5] hover:ring-line"}`}
              style={on ? { background: color } : undefined}
            >
              <span
                className="block font-display text-2xl leading-none tabular-nums"
                style={on ? undefined : { color }}
              >
                {base.filter((p) => inGroup(p, k)).length.toLocaleString("en-CA")}
              </span>
              <span className={`mt-1 block text-xs font-bold ${on ? "" : "text-muted"}`}>
                {label}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_280px]">
        <Panel>
          <form className="mb-4 flex flex-wrap gap-2" action="/admin/emails/subscribers">
            {g !== "all" ? <input type="hidden" name="g" value={g} /> : null}
            <input
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="Search name or email"
              aria-label="Search"
              className={`${aInput} min-w-48 flex-1`}
            />
            <select
              name="tag"
              defaultValue={tag}
              aria-label="Tag"
              className={`${aInput} w-auto`}
            >
              <option value="">Any tag</option>
              {((tagRows.data ?? []) as { id: string; name: string }[]).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select
              name="act"
              defaultValue={sp.act ?? ""}
              aria-label="Activity"
              className={`${aInput} w-auto`}
            >
              <option value="">Any activity</option>
              <option value="opened">Opened in the last 30 days</option>
              <option value="never">Got emails, never opened</option>
              <option value="clicked">Clicked a link</option>
            </select>
            <button className="min-h-10 rounded-xl bg-brand px-4 text-sm font-bold text-on-brand">
              Filter
            </button>
          </form>
          <Table head={["Person", "Type", "Tags", "Opened", "Email", "Added"]}>
            {shown.map((p, i) => (
              <tr key={p.key}>
                <td className={td}>
                  <Link href={p.href} className="flex items-center gap-3">
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
                      style={{ background: AV[i % AV.length] }}
                      aria-hidden="true"
                    >
                      {p.name
                        .split(" ")
                        .map((s) => s.charAt(0))
                        .join("")
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <b className="block text-brand">{p.name}</b>
                      <span className="block max-w-56 truncate text-xs text-muted">
                        {p.email}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className={td}>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${p.kind === "lead" ? "bg-[#e2eef8] text-[#2E7FC0]" : p.kind === "app" ? "bg-[#ece9fb] text-[#5B4BD6]" : "bg-[#e3f2e8] text-[#2F8A4E]"}`}
                  >
                    {p.kind === "lead"
                      ? "Lead"
                      : p.kind === "app"
                        ? "App member"
                        : "Lead + app"}
                  </span>
                  <div className="mt-1 text-[11px] text-muted">{p.source}</div>
                </td>
                <td className={td}>
                  <div className="flex max-w-48 flex-wrap gap-1">
                    {p.tags.slice(0, 3).map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-page px-2 py-0.5 text-[10px] font-bold text-brand"
                      >
                        {t}
                      </span>
                    ))}
                    {p.tags.length > 3 ? (
                      <span className="text-[10px] text-muted">+{p.tags.length - 3}</span>
                    ) : null}
                  </div>
                </td>
                <td className={td}>
                  {p.sent ? (
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-14 overflow-hidden rounded-full bg-[#eceef4]">
                        <span
                          className="block h-full rounded-full bg-accent"
                          style={{ width: `${Math.round((p.opened / p.sent) * 100)}%` }}
                        />
                      </span>
                      <span className="text-xs tabular-nums text-muted">
                        {p.opened} of {p.sent}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-muted">–</span>
                  )}
                </td>
                <td className={td}>
                  {p.bounced ? (
                    <Status tone="bad">Bounced</Status>
                  ) : p.unsub ? (
                    <Status tone="warn">Unsubscribed</Status>
                  ) : p.canEmail ? (
                    <Status tone="ok">Can email</Status>
                  ) : (
                    <Status tone="mute">No permission</Status>
                  )}
                </td>
                <td className={`${td} whitespace-nowrap text-xs text-muted`}>
                  {new Date(p.added).toLocaleDateString("en-CA", {
                    timeZone: "America/Vancouver",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </td>
              </tr>
            ))}
          </Table>
          {rows.length === 0 ? (
            <p className="py-3 text-sm text-muted">No one matches.</p>
          ) : null}
          {rows.length > shown.length ? (
            <p className="pt-2 text-xs text-muted">
              Showing the newest 150 of {rows.length.toLocaleString("en-CA")}. Search or
              filter to find someone.
            </p>
          ) : null}
          <p className="mt-3 text-xs text-muted">
            Tap a lead to open it in Leads (tags, notes, email permission), or an app
            member to open their profile. Import leads in{" "}
            <Link href="/admin/leads/import" className="font-bold text-brand underline">
              Leads → Import
            </Link>
            .
          </p>
        </Panel>
        <div className="grid gap-4">
          <Panel title="Where they came from">
            <div className="flex justify-center">
              <svg
                viewBox="0 0 150 150"
                width="160"
                height="160"
                role="img"
                aria-label="Subscribers by source"
              >
                {srcList.map(([label, n], i) => {
                  const len = (C * n) / Math.max(1, srcTotal);
                  const el = (
                    <circle
                      key={label}
                      cx="75"
                      cy="75"
                      r="54"
                      fill="none"
                      stroke={AV[i % AV.length]}
                      strokeWidth="20"
                      strokeDasharray={`${len} ${C - len}`}
                      strokeDashoffset={-off}
                      transform="rotate(-90 75 75)"
                    >
                      <title>{`${label}: ${n}`}</title>
                    </circle>
                  );
                  off += len;
                  return el;
                })}
                <text
                  x="75"
                  y="74"
                  textAnchor="middle"
                  fontSize="22"
                  fill="#141B36"
                  style={{ fontFamily: "var(--font-cal), sans-serif" }}
                >
                  {people.length.toLocaleString("en-CA")}
                </text>
                <text x="75" y="92" textAnchor="middle" fontSize="10" fill="#6b7287">
                  people
                </text>
              </svg>
            </div>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {srcList.map(([label, n], i) => (
                <li key={label} className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: AV[i % AV.length] }}
                    aria-hidden="true"
                  />
                  <span className="flex-1">{label}</span>
                  <b className="tabular-nums">{n.toLocaleString("en-CA")}</b>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Email to a group">
            <p className="text-sm text-muted">
              Start a campaign for {tagLabel ? `everyone tagged “${tagLabel}”` : "a tag"}{" "}
              straight from here.
            </p>
            <Link
              href={
                tag
                  ? `/admin/emails/new?leads=1&lead_tag=${tag}`
                  : "/admin/emails/new?leads=1"
              }
              className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-brand px-4 text-sm font-bold text-on-brand"
            >
              Create campaign
            </Link>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {((tagRows.data ?? []) as { id: string; name: string }[])
                .slice(0, 10)
                .map((t) => (
                  <Link
                    key={t.id}
                    href={href({ tag: t.id })}
                    className={chipCls(tag === t.id)}
                  >
                    {t.name}
                  </Link>
                ))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
