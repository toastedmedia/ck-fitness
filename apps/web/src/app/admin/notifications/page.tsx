import type { Metadata } from "next";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, Table, aInput, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { pushReach } from "@/lib/push-broadcast";
import { sendAnnouncement } from "../actions";

export const metadata: Metadata = { title: "Push notifications" };
export const maxDuration = 60;

const LINKS: [string, string][] = [
  ["", "Notifications list (default)"],
  ["/home", "Home"],
  ["/programs", "All trainings"],
  ["/accountability", "My week"],
  ["/accountability/checkin", "Weekly check-in"],
  ["/accountability/diet", "Meal plan"],
  ["/progress", "Progress"],
  ["/progress/photos", "Progress photos"],
  ["/profile", "Profile"],
];

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    dateStyle: "medium",
    timeStyle: "short",
  });

const AUD: Record<string, string> = {
  all: "Everyone",
  free: "Free members",
  member: "Members",
  premium: "Premium",
};

/** Admin -> Messages -> Push notifications: send a push to members' phones (and their in-app list). */
export default async function AdminNotifications({
  searchParams,
}: {
  searchParams: Promise<{
    sent?: string;
    phones?: string;
    browsers?: string;
    test?: string;
    error?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [reach, { data: programs }, { data: tags }, { data: history }, month] =
    await Promise.all([
      pushReach(db),
      db.from("programs").select("slug,title").eq("published", true).order("sort_order"),
      db.from("member_tags").select("id,name").order("name"),
      db
        .from("admin_audit_log")
        .select("created_at,target,details")
        .eq("action", "announcement.send")
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("admin_audit_log")
        .select("id", { count: "exact", head: true })
        .eq("action", "announcement.send")
        .gte("created_at", monthAgo),
    ]);
  const rows = (history ?? []) as {
    created_at: string;
    target: string;
    details: Record<string, unknown> | null;
  }[];

  return (
    <>
      <H1 sub="Send a message to members' phones and their in-app notification list. Tapping it opens the page you choose.">
        Push notifications
      </H1>
      {sp.sent ? (
        <Flash>
          Sent to {sp.sent} members: {sp.phones ?? 0} iPhone push
          {sp.phones === "1" ? "" : "es"} delivered to Apple
          {sp.browsers && sp.browsers !== "0" ? `, ${sp.browsers} browser pushes` : ""}.
          Everyone in the list also sees it in their in-app notifications.
        </Flash>
      ) : null}
      {sp.test ? (
        <Flash bad={sp.phones === "0" && sp.browsers === "0"}>
          {sp.phones !== "0" || sp.browsers !== "0"
            ? `Test sent to your own phone (${sp.phones} iPhone, ${sp.browsers} browser). Nobody else got it.`
            : "Test not delivered: your account has no phone with notifications on. Open the iPhone app, sign in with this account and tap Allow when it asks about notifications (or Profile -> Notifications), then try again."}
        </Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          {sp.error === "title"
            ? "Please add a title."
            : sp.error === "sure"
              ? "Nothing was sent. Tick the box to confirm before sending to members."
              : "Links must start with / (for example /programs)."}
        </Flash>
      ) : null}
      {!reach.apns && !reach.fcm ? (
        <Flash bad>
          Phone push is not set up on the server (APNS_KEY / APNS_KEY_ID for iPhone,
          FCM_SERVICE_ACCOUNT for Android, missing in Vercel). Messages will only appear
          inside the app.
        </Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon={STAT_ICONS.user}
          color="#2F8A4E"
          label="Phones with notifications on"
          value={reach.phonePeople}
          note={<span className="text-muted">members with the iPhone app</span>}
        />
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#2E7FC0"
          label="Phones registered"
          value={reach.phones}
          note={<span className="text-muted">one member can have several</span>}
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#C79A3B"
          label="Push switched on"
          value={reach.pushOn}
          note={<span className="text-muted">in Profile -&gt; Notifications</span>}
        />
        <StatCard
          icon={STAT_ICONS.send}
          color="#5B4BD6"
          label="Sent in the last 30 days"
          value={month.count ?? 0}
          note={<span className="text-muted">pushes sent from this page</span>}
        />
      </div>
      <p className="rounded-xl bg-page p-3 text-xs text-muted">
        Only people who downloaded the iPhone app (1.0.1 or later), signed in and tapped
        Allow can get a phone push. The app asks right after sign-in; members can also
        turn it on in Profile -&gt; Notifications. Everyone else still sees the message in
        the app&apos;s notification list.
      </p>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Panel title="New push notification" className="lg:col-span-3">
          <form action={sendAnnouncement} className="flex flex-col gap-3">
            <label className="text-xs font-bold text-brand">
              Title (shown in bold on the lock screen)
              <input name="title" required maxLength={100} className={aInput} />
            </label>
            <label className="text-xs font-bold text-brand">
              Message
              <textarea
                name="body"
                rows={3}
                maxLength={400}
                className={`${aInput} py-2`}
                placeholder="Keep it short: about 2 lines show on the lock screen."
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Opens this page when tapped
              <select name="link" className={aInput} defaultValue="">
                {LINKS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
                {((programs ?? []) as { slug: string; title: string }[]).map((p) => (
                  <option key={p.slug} value={`/programs/${p.slug}`}>
                    Training: {p.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-brand">
              Or type a page in the app (optional, starts with /)
              <input
                name="link_custom"
                placeholder="/programs/winter-challenge"
                className={aInput}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Who gets it
              <select name="audience" className={aInput}>
                <option value="all">Everyone</option>
                <option value="free">Free members</option>
                <option value="member">Members (including premium)</option>
                <option value="premium">Premium only</option>
              </select>
            </label>
            {(tags ?? []).length ? (
              <label className="text-xs font-bold text-brand">
                Only people with this tag (optional)
                <select name="tag_id" className={aInput} defaultValue="">
                  <option value="">Any tag</option>
                  {((tags ?? []) as { id: string; name: string }[]).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="app_only" className="size-4 accent-brand" />
              Only people who have the iPhone app (skip the in-app note for website-only
              members)
            </label>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              <ABtn name="mode" value="test">
                Send a test to my phone only
              </ABtn>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="sure" className="size-4 accent-brand" />I am
              sure: send this to the members chosen above
            </label>
            <div>
              <ABtn variant="primary" name="mode" value="send">
                Send push notification
              </ABtn>
            </div>
            <p className="text-xs text-muted">
              Keep pushes useful and occasional (new training, challenge starting,
              reminder). Too many and people switch notifications off.
            </p>
          </form>
        </Panel>

        <Panel title="Sent" className="lg:col-span-2">
          {rows.length ? (
            <Table head={["When", "Title", "Who", "Members", "iPhones"]}>
              {rows.map((r) => (
                <tr key={r.created_at}>
                  <td className={td}>{when(r.created_at)}</td>
                  <td className={td}>
                    <span className="font-semibold">
                      {String(r.details?.title ?? "")}
                    </span>
                    {r.details?.body ? (
                      <span className="block text-xs text-muted">
                        {String(r.details.body)}
                      </span>
                    ) : null}
                  </td>
                  <td className={td}>
                    {AUD[r.target] ?? r.target}
                    {r.details?.app_only ? " (app only)" : ""}
                    {r.details?.tag ? " + tag" : ""}
                  </td>
                  <td className={td}>{String(r.details?.recipients ?? "-")}</td>
                  <td className={td}>
                    {r.details?.phones === undefined
                      ? "not sent (older)"
                      : String(r.details.phones)}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="text-sm text-muted">Nothing sent yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
