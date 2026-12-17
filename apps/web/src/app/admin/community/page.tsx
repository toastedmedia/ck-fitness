/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { MUTE_OPTIONS, REPORT_REASONS, timeAgo, nameCase, personName } from "@ck/core";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { SUPPORT, requireStaff } from "@/lib/admin";
import { imageUrls, photoApprovalOn } from "@/lib/community";
import {
  approvePost,
  dismissReports,
  moderateContent,
  muteMember,
  postAnnouncement,
  rejectPost,
  setCommunityAudience,
  setCommunityBan,
  setPhotoApproval,
  togglePin,
} from "../actions";

export const metadata: Metadata = { title: "Community" };

type Post = {
  id: string;
  user_id: string;
  author_name: string;
  category: string;
  body: string;
  status: string;
  pinned: boolean;
  report_count: number;
  like_count: number;
  comment_count: number;
  created_at: string;
};
type Comment = {
  id: string;
  user_id: string;
  author_name: string;
  body: string;
  status: string;
  post_id: string;
  created_at: string;
};
type Report = {
  id: string;
  post_id: string | null;
  comment_id: string | null;
  reason: string;
  note: string | null;
  created_at: string;
};
const REASON = new Map<string, string>(REPORT_REASONS);
const AV = ["#5B4BD6", "#D9578A", "#2F8A4E", "#2E7FC0", "#C79A3B", "#D9772A"];
const avColor = (id: string) =>
  AV[[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AV.length];
function Avatar({ id, name }: { id: string; name: string }) {
  const parts = name.trim().split(/\s+/);
  const ini = ((parts[0] ?? "?").charAt(0) + (parts[1] ?? "").charAt(0)).toUpperCase();
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
      style={{ background: avColor(id) }}
      aria-hidden="true"
    >
      {ini || "?"}
    </span>
  );
}

export default async function AdminCommunity({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, db, roles } = await requireStaff(SUPPORT);
  const isOps = roles.includes("owner") || roles.includes("admin");
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [
    { data: reports },
    { data: recent },
    { data: setting },
    { data: muted },
    { count: weekPosts },
  ] = await Promise.all([
    supabase
      .from("community_reports")
      .select("id,post_id,comment_id,reason,note,created_at")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("community_posts")
      .select(
        "id,user_id,author_name,category,body,status,pinned,report_count,like_count,comment_count,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("app_settings")
      .select("value")
      .eq("key", "community_audience")
      .maybeSingle(),
    db
      .from("profiles")
      .select("user_id,first_name,last_name,community_muted_until,community_banned")
      .or("community_banned.eq.true,community_muted_until.gt.now()"),
    supabase
      .from("community_posts")
      .select("id", { count: "exact", head: true })
      .gte("created_at", weekAgo),
  ]);
  const { data: pendingRows } = await supabase
    .from("community_posts")
    .select("id,author_name,category,body,created_at")
    .eq("approval_status", "pending")
    .order("created_at");
  const pending = (pendingRows ?? []) as {
    id: string;
    author_name: string;
    category: string;
    body: string;
    created_at: string;
  }[];
  const [pendingImages, approvalOn] = await Promise.all([
    imageUrls(
      supabase,
      pending.map((p) => p.id),
    ),
    photoApprovalOn(supabase),
  ]);
  const open = (reports ?? []) as Report[];
  const postIds = [...new Set(open.map((r) => r.post_id).filter(Boolean))] as string[];
  const commentIds = [
    ...new Set(open.map((r) => r.comment_id).filter(Boolean)),
  ] as string[];
  const [{ data: rp }, { data: rc }] = await Promise.all([
    postIds.length
      ? supabase
          .from("community_posts")
          .select(
            "id,user_id,author_name,category,body,status,pinned,report_count,like_count,comment_count,created_at",
          )
          .in("id", postIds)
      : { data: [] },
    commentIds.length
      ? supabase
          .from("community_comments")
          .select("id,user_id,author_name,body,status,post_id,created_at")
          .in("id", commentIds)
      : { data: [] },
  ]);
  const posts = new Map(((rp ?? []) as Post[]).map((p) => [p.id, p]));
  const comments = new Map(((rc ?? []) as Comment[]).map((c) => [c.id, c]));
  const audience = String(setting?.value ?? "all").replace(/^"|"$/g, "");

  const groups = [
    ...postIds.map((id) => ({
      kind: "post" as const,
      id,
      item: posts.get(id),
      reasons: open.filter((r) => r.post_id === id),
    })),
    ...commentIds.map((id) => ({
      kind: "comment" as const,
      id,
      item: comments.get(id),
      reasons: open.filter((r) => r.comment_id === id),
    })),
  ].filter((g) => g.item);

  const actions = (
    kind: "post" | "comment",
    id: string,
    userId: string,
    status: string,
    withDismiss: boolean,
  ) => (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {withDismiss ? (
        <form action={dismissReports.bind(null, kind, id)}>
          <ABtn variant="ghost">Keep visible</ABtn>
        </form>
      ) : null}
      {status !== "visible" ? (
        <form action={moderateContent.bind(null, kind, id, "visible")}>
          <ABtn variant="ghost">Restore</ABtn>
        </form>
      ) : (
        <form action={moderateContent.bind(null, kind, id, "hidden")}>
          <ABtn variant="ghost">Hide</ABtn>
        </form>
      )}
      <form action={moderateContent.bind(null, kind, id, "removed")}>
        <ABtn variant="danger">Remove</ABtn>
      </form>
      <form action={muteMember.bind(null, userId)} className="flex items-center gap-1">
        <select
          name="days"
          aria-label="Mute length"
          className="min-h-10 rounded-[10px] border border-[#c9ccda] bg-surface px-2 text-sm"
        >
          {MUTE_OPTIONS.map(([d, l]) => (
            <option key={d} value={d}>
              {l}
            </option>
          ))}
        </select>
        <ABtn variant="ghost">Mute author</ABtn>
      </form>
      {isOps ? (
        <form action={setCommunityBan.bind(null, userId, true)}>
          <ABtn variant="danger">Ban author</ABtn>
        </form>
      ) : null}
    </div>
  );

  type Muted = {
    user_id: string;
    first_name: string;
    last_name: string;
    community_muted_until: string | null;
    community_banned: boolean;
  };
  const mutedList = (muted ?? []) as Muted[];
  const recentPosts = (recent ?? []) as Post[];

  return (
    <>
      <H1
        sub="Approve photo posts, deal with reports and keep the member community kind and safe."
        right={
          <Link
            href="/community"
            className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand hover:border-brand/40"
          >
            Open community
          </Link>
        }
      >
        Community
      </H1>
      {sp.saved ? <Flash>Done.</Flash> : null}
      {sp.error ? <Flash bad>Please write something first.</Flash> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#D9772A"
          label="Photo posts waiting"
          value={pending.length}
          note={
            <span className="text-muted">
              {approvalOn ? "Approval is on" : "Approval is off"}
            </span>
          }
          href="#approvals"
        />
        <StatCard
          icon={STAT_ICONS.stop}
          color="#D9578A"
          label="Reports to review"
          value={groups.length}
          note={
            <span className="text-muted">
              {open.length} report{open.length === 1 ? "" : "s"} in total
            </span>
          }
          href="#reports"
        />
        <StatCard
          icon={STAT_ICONS.send}
          color="#2E7FC0"
          label="Posts in the last 7 days"
          value={weekPosts ?? 0}
          href="#latest"
        />
        <StatCard
          icon={STAT_ICONS.users}
          color="#5B4BD6"
          label="Muted or banned"
          value={mutedList.length}
          note={
            <span className="text-muted">
              {mutedList.filter((m) => m.community_banned).length} banned
            </span>
          }
          href="#muted"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div id="approvals" className="scroll-mt-4">
          <Panel title={`Photo posts awaiting approval (${pending.length})`}>
            {pending.length === 0 ? (
              <p className="text-sm text-muted">
                Nothing is waiting.{" "}
                {approvalOn
                  ? "Posts with photos from members are held here until you approve them."
                  : "Photo approval is switched off, so photo posts appear straight away."}
              </p>
            ) : (
              pending.map((p) => (
                <div key={p.id} className="border-b border-line py-3 last:border-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Avatar id={p.id} name={nameCase(p.author_name)} />
                    <b className="text-brand">{nameCase(p.author_name)}</b>
                    <span className="text-xs text-muted">{timeAgo(p.created_at)}</span>
                    <Status tone="mute">{p.category}</Status>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm">{p.body}</p>
                  <ul className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
                    {(pendingImages.get(p.id) ?? []).map((u, i) => (
                      <li key={u}>
                        <a href={u} target="_blank" rel="noreferrer">
                          <img
                            src={u}
                            alt={`Photo ${i + 1}`}
                            className="aspect-square w-full rounded-xl object-cover"
                          />
                        </a>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex gap-2">
                    <form action={approvePost.bind(null, p.id)}>
                      <ABtn variant="primary">Approve</ABtn>
                    </form>
                    <form action={rejectPost.bind(null, p.id)}>
                      <ABtn variant="danger">Reject</ABtn>
                    </form>
                  </div>
                </div>
              ))
            )}
          </Panel>
        </div>

        <div id="reports" className="scroll-mt-4">
          <Panel title={`Reports waiting (${groups.length})`}>
            {groups.length === 0 ? (
              <p className="text-sm text-muted">
                Nothing to review. Posts reported by three different members are hidden
                automatically and appear here.
              </p>
            ) : (
              groups.map((g) => (
                <div
                  key={`${g.kind}-${g.id}`}
                  className="border-b border-line py-3 last:border-0"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Avatar id={g.item!.user_id} name={nameCase(g.item!.author_name)} />
                    <b className="text-brand">{nameCase(g.item!.author_name)}</b>
                    <span className="text-xs text-muted">
                      {timeAgo(g.item!.created_at)}
                    </span>
                    <Status tone="bad">
                      {g.reasons.length} report{g.reasons.length === 1 ? "" : "s"}
                    </Status>
                    <Status tone="mute">{g.kind}</Status>
                    {g.item!.status !== "visible" ? (
                      <Status tone="warn">{g.item!.status}</Status>
                    ) : null}
                  </div>
                  <p className="mt-2 whitespace-pre-line rounded-xl bg-page p-3 text-sm">
                    {g.item!.body}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {g.reasons.map((r) => REASON.get(r.reason) ?? r.reason).join(" · ")}
                    {g.reasons.some((r) => r.note)
                      ? ` — "${g.reasons.find((r) => r.note)?.note}"`
                      : ""}
                  </p>
                  {actions(g.kind, g.id, g.item!.user_id, g.item!.status, true)}
                </div>
              ))
            )}
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Post an announcement as the CK Team" className="lg:col-span-2">
          <form action={postAnnouncement} className="flex flex-col gap-2">
            <textarea
              name="body"
              rows={3}
              maxLength={1000}
              required
              aria-label="Announcement"
              className={`${aInput} py-2`}
              placeholder="Welcome to the community! Remember to be kind..."
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="pinned"
                className="size-4 accent-brand"
                defaultChecked
              />{" "}
              Pin to the top
            </label>
            <ABtn variant="primary" className="self-start">
              Post announcement
            </ABtn>
          </form>
        </Panel>

        <div id="muted" className="scroll-mt-4">
          <Panel title="Muted or banned members">
            {mutedList.map((m) => (
              <div
                key={m.user_id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar id={m.user_id} name={personName(m)} />
                  <span className="min-w-0">
                    <Link
                      className="block font-bold text-brand hover:underline"
                      href={`/admin/users/${m.user_id}`}
                    >
                      {personName(m)}
                    </Link>
                    {m.community_banned ? (
                      <Status tone="bad">banned</Status>
                    ) : (
                      <Status tone="warn">
                        muted until{" "}
                        {new Date(m.community_muted_until!).toLocaleDateString("en-CA", {
                          timeZone: "America/Vancouver",
                        })}
                      </Status>
                    )}
                  </span>
                </span>
                {isOps && m.community_banned ? (
                  <form action={setCommunityBan.bind(null, m.user_id, false)}>
                    <ABtn variant="ghost">Lift ban</ABtn>
                  </form>
                ) : null}
              </div>
            ))}
            {mutedList.length === 0 ? (
              <p className="text-sm text-muted">Nobody is muted or banned.</p>
            ) : null}
          </Panel>
        </div>
      </div>

      <div id="latest" className="scroll-mt-4">
        <Panel title="Latest posts">
          {recentPosts.map((p) => (
            <div key={p.id} className="border-b border-line py-3 last:border-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Avatar id={p.user_id} name={nameCase(p.author_name)} />
                <b className="text-brand">{nameCase(p.author_name)}</b>
                <span className="text-xs text-muted">{timeAgo(p.created_at)}</span>
                <Status tone="mute">{p.category}</Status>
                {p.pinned ? <Status tone="warn">pinned</Status> : null}
                {p.status !== "visible" ? <Status tone="bad">{p.status}</Status> : null}
                <span className="text-xs text-muted">
                  ♥ {p.like_count} · {p.comment_count} comments · {p.report_count} reports
                </span>
              </div>
              <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm">{p.body}</p>
              <div className="flex flex-wrap items-center gap-2">
                <form action={togglePin.bind(null, p.id, !p.pinned)}>
                  <ABtn variant="ghost" className="mt-2">
                    {p.pinned ? "Unpin" : "Pin"}
                  </ABtn>
                </form>
                {actions("post", p.id, p.user_id, p.status, false)}
              </div>
            </div>
          ))}
          {recentPosts.length === 0 ? (
            <p className="text-sm text-muted">No posts yet.</p>
          ) : null}
        </Panel>
      </div>

      {isOps ? (
        <Panel title="Community settings">
          <div className="grid gap-4 md:grid-cols-2">
            <form action={setPhotoApproval} className="flex flex-wrap items-end gap-2">
              <label className="flex-1 text-xs font-bold text-brand">
                Posts with photos
                <select
                  name="approval"
                  defaultValue={approvalOn ? "on" : "off"}
                  className={aInput}
                >
                  <option value="on">
                    Wait for staff approval (recommended at first)
                  </option>
                  <option value="off">Appear straight away</option>
                </select>
              </label>
              <ABtn variant="primary">Save</ABtn>
            </form>
            <form
              action={setCommunityAudience}
              className="flex flex-wrap items-end gap-2"
            >
              <label className="flex-1 text-xs font-bold text-brand">
                Who can use the community
                <select name="audience" defaultValue={audience} className={aInput}>
                  <option value="all">All members (free and paid)</option>
                  <option value="members">Paid members only</option>
                </select>
              </label>
              <ABtn variant="primary">Save</ABtn>
            </form>
          </div>
        </Panel>
      ) : null}
    </>
  );
}
