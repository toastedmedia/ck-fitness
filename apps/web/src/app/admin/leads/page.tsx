import type { Metadata } from "next";
import Link from "next/link";
import {
  CRM_SOURCES,
  CRM_STAGES,
  dayKey,
  sourceLabel,
  stageLabel,
  timeLabel,
  zonedTime,
} from "@ck/core";
import {
  ABtn,
  Flash,
  H1,
  Panel,
  Status,
  Table,
  Tile,
  aInput,
  td,
} from "@/components/admin/ui";
import { LeadBoard, type BoardCard } from "@/components/admin/LeadBoard";
import { LeadModal } from "@/components/admin/LeadModal";
import { requireStaff } from "@/lib/admin";
import { CRM_ROLES, contactName, readAll, type ContactRow } from "@/lib/leads";
import { bulkLeads, createContact } from "./actions";
import { LeadDetail } from "./LeadDetail";

export const metadata: Metadata = { title: "Leads" };

const TZ = "America/Vancouver";
const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", {
    timeZone: TZ,
    month: "short",
    day: "numeric",
  });
const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const digits = (p: string | null) => (p ?? "").replace(/\D/g, "");
const STAGE_TONE: Record<string, "ok" | "warn" | "bad" | "mute"> = {
  new: "warn",
  contacted: "mute",
  consult_booked: "ok",
  consult_done: "ok",
  client: "ok",
  lost: "bad",
};

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    q?: string;
    tag?: string;
    source?: string;
    stage?: string;
    error?: string;
    deleted?: string;
    add?: string;
    page?: string;
    bulk?: string;
    bulk_deleted?: string;
    bulk_error?: string;
    lead?: string;
    saved?: string;
    booked?: string;
    book_error?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff([...CRM_ROLES]);
  const view = sp.view === "list" ? "list" : "board";
  const { rows: all, error } = await readAll<ContactRow>((a, b) =>
    db
      .from("crm_contacts")
      .select("*")
      .order("last_activity_at", { ascending: false })
      .order("id")
      .range(a, b),
  );
  const [tagRows, mapRows, bookingRows, taskRows] = await Promise.all([
    db.from("member_tags").select("id, name").order("name"),
    readAll<{ contact_id: string; tag_id: string }>((a, b) =>
      db
        .from("crm_contact_tags")
        .select("contact_id, tag_id")
        .order("contact_id")
        .order("tag_id")
        .range(a, b),
    ).then((r) => ({ data: r.rows })),
    db
      .from("bookings")
      .select("contact_id, starts_at")
      .eq("status", "booked")
      .gte("starts_at", new Date().toISOString())
      .order("starts_at"),
    db.from("crm_tasks").select("contact_id, due_at").is("done_at", null),
  ]);
  const tags = (tagRows.data ?? []) as { id: string; name: string }[];
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const tagsOf = new Map<string, string[]>();
  for (const m of (mapRows.data ?? []) as { contact_id: string; tag_id: string }[]) {
    const n = tagName.get(m.tag_id);
    if (n) tagsOf.set(m.contact_id, [...(tagsOf.get(m.contact_id) ?? []), n]);
  }
  const nextConsult = new Map<string, string>();
  for (const b of (bookingRows.data ?? []) as {
    contact_id: string | null;
    starts_at: string;
  }[])
    if (b.contact_id && !nextConsult.has(b.contact_id))
      nextConsult.set(b.contact_id, b.starts_at);
  const tasksDue = new Map<string, number>();
  const endToday = zonedTime(dayKey(new Date(), TZ), "23:59", TZ);
  for (const t of (taskRows.data ?? []) as {
    contact_id: string;
    due_at: string | null;
  }[])
    if (t.due_at && new Date(t.due_at) <= endToday)
      tasksDue.set(t.contact_id, (tasksDue.get(t.contact_id) ?? 0) + 1);

  const q = (sp.q ?? "").trim().toLowerCase();
  const tagFilter = tags.find((t) => t.id === sp.tag)?.name;
  const list = all.filter(
    (c) =>
      (!q ||
        contactName(c).toLowerCase().includes(q) ||
        (c.email ?? "").includes(q) ||
        digits(c.phone).includes(q.replace(/\D/g, "") || "§")) &&
      (!tagFilter || (tagsOf.get(c.id) ?? []).includes(tagFilter)) &&
      (!sp.source || c.source === sp.source) &&
      (view === "board" || !sp.stage || c.stage === sp.stage),
  );
  const weekAgo = Date.now() - 7 * 86400000;
  const PER_PAGE = 100;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const pageNo = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const here = `/admin/leads?${new URLSearchParams(
    Object.entries({
      view,
      q: sp.q ?? "",
      tag: sp.tag ?? "",
      source: sp.source ?? "",
      stage: sp.stage ?? "",
    }).filter(([, v]) => v),
  ).toString()}`;

  const leadHref = `${here}&lead=`;
  const openLead = /^[0-9a-f-]{36}$/.test(sp.lead ?? "") ? sp.lead! : null;
  const cards: BoardCard[] = list.map((c) => ({
    id: c.id,
    name: contactName(c),
    meta: `${sourceLabel(c.source)} · ${ago(c.last_activity_at)}`,
    stage: c.stage,
    phone: c.phone,
    tags: tagsOf.get(c.id) ?? [],
    consult: nextConsult.has(c.id)
      ? `${shortDay(nextConsult.get(c.id)!)}, ${timeLabel(nextConsult.get(c.id)!)}`
      : null,
    followUpDue: Boolean(tasksDue.get(c.id)),
  }));

  return (
    <>
      <H1
        right={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/leads/import"
              className="inline-flex min-h-10 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
            >
              Import CSV
            </Link>
            <a
              href={`/admin/leads/export${sp.tag ? `?tag=${sp.tag}` : ""}`}
              className="inline-flex min-h-10 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
            >
              Export CSV
            </a>
            <Link
              href="/admin/leads/automations"
              className="inline-flex min-h-10 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
            >
              Automations
            </Link>
            <Link
              href="/admin/calendar"
              className="inline-flex min-h-10 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
            >
              Calendar
            </Link>
            <a
              href="#add"
              className="inline-flex min-h-10 items-center rounded-button bg-brand px-4 text-xs font-bold text-on-brand"
            >
              + Add contact
            </a>
          </div>
        }
      >
        Leads
      </H1>
      <p className="text-sm text-muted">
        Everyone who booked a consultation or messaged us, and where they are. Website
        bookings land here on their own. Drag a card to another column to change its
        stage, or click a name to open the lead (notes, follow-ups, booking) without
        leaving this page.
      </p>
      {error ? (
        <Flash bad>Leads are not ready yet. Run the latest database update (0036).</Flash>
      ) : null}
      {sp.deleted ? <Flash>Contact deleted.</Flash> : null}
      {sp.bulk ? <Flash>Done: {sp.bulk} contacts updated.</Flash> : null}
      {sp.bulk_deleted ? <Flash>Deleted {sp.bulk_deleted} contacts.</Flash> : null}
      {sp.bulk_error === "confirm" ? (
        <Flash bad>
          Nothing was deleted. To delete, type DELETE (in capitals) in the box.
        </Flash>
      ) : null}
      {sp.tag && tagFilter ? (
        <p className="text-sm">
          <Link
            href={`/admin/emails/new?leads=1&lead_tag=${sp.tag}`}
            className="font-bold text-brand underline"
          >
            Email the leads tagged &quot;{tagFilter}&quot; →
          </Link>
        </p>
      ) : null}
      {sp.error && !openLead ? (
        <Flash bad>
          {sp.error === "email"
            ? "That email address does not look right."
            : sp.error === "name"
              ? "Add at least a first name or an email."
              : "Could not save. Try again."}
        </Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          value={all.filter((c) => new Date(c.created_at).getTime() > weekAgo).length}
          label="New in the last 7 days"
        />
        <Tile value={nextConsult.size} label="Upcoming consultations" />
        <Tile
          value={[...tasksDue.values()].reduce((a, b) => a + b, 0)}
          label="Follow-ups due today"
        />
        <Tile value={all.filter((c) => c.stage === "client").length} label="Clients" />
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/admin/leads">
        <input type="hidden" name="view" value={view} />
        <label className="min-w-0 flex-1 text-xs font-bold text-brand">
          Search
          <input
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Name, email or phone"
            className={`${aInput} mt-1 font-normal`}
          />
        </label>
        <label className="text-xs font-bold text-brand">
          Tag
          <select
            name="tag"
            defaultValue={sp.tag ?? ""}
            className={`${aInput} mt-1 font-normal`}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-brand">
          Source
          <select
            name="source"
            defaultValue={sp.source ?? ""}
            className={`${aInput} mt-1 font-normal`}
          >
            <option value="">All sources</option>
            {CRM_SOURCES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {view === "list" ? (
          <label className="text-xs font-bold text-brand">
            Stage
            <select
              name="stage"
              defaultValue={sp.stage ?? ""}
              className={`${aInput} mt-1 font-normal`}
            >
              <option value="">All stages</option>
              {CRM_STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <ABtn variant="primary">Filter</ABtn>
      </form>

      <div className="flex gap-1 text-sm" role="tablist" aria-label="View">
        {(["board", "list"] as const).map((v) => (
          <Link
            key={v}
            href={`/admin/leads?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.tag ? { tag: sp.tag } : {}), ...(sp.source ? { source: sp.source } : {}), view: v }).toString()}`}
            aria-current={view === v ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 font-bold ${view === v ? "bg-brand text-on-brand" : "border-2 border-line text-brand"}`}
          >
            {v === "board" ? "Pipeline" : "List"}
          </Link>
        ))}
        <span className="ml-auto self-center text-xs text-muted">
          {list.length} of {all.length} contacts
        </span>
      </div>

      {view === "board" ? (
        <LeadBoard
          stages={CRM_STAGES.map((st) => ({ key: st.key, label: st.label }))}
          cards={cards}
          leadHref={leadHref}
        />
      ) : (
        <Panel>
          <form action={bulkLeads} className="grid gap-3">
            <input type="hidden" name="back" value={here} />
            <input type="hidden" name="all_ids" value={list.map((c) => c.id).join(",")} />
            <div className="sticky top-0 z-10 grid gap-2 rounded-xl border-2 border-line bg-surface p-3 sm:grid-cols-[auto_1fr_auto]">
              <fieldset className="flex flex-wrap items-center gap-3 text-sm">
                <legend className="sr-only">Which people</legend>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="scope"
                    value="selected"
                    defaultChecked
                    className="size-4 accent-brand"
                  />
                  Ticked people
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="scope"
                    value="all"
                    className="size-4 accent-brand"
                  />
                  All {list.length} shown by the filter
                </label>
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <label className="sr-only" htmlFor="bulk-op">
                  Action
                </label>
                <select
                  id="bulk-op"
                  name="op"
                  className={`${aInput} max-w-[12rem]`}
                  defaultValue="add_tag"
                >
                  <option value="add_tag">Add tag</option>
                  <option value="remove_tag">Remove tag</option>
                  <option value="stage">Move to stage</option>
                  <option value="delete">Delete for good (type DELETE)</option>
                </select>
                <label className="sr-only" htmlFor="bulk-tag">
                  Tag or stage
                </label>
                <input
                  id="bulk-tag"
                  name="value"
                  list="bulk-values"
                  required
                  placeholder="Tag name, stage, or DELETE"
                  className={`${aInput} min-w-[12rem] flex-1`}
                />
                <datalist id="bulk-values">
                  {tags.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                  {CRM_STAGES.map((st) => (
                    <option key={st.key} value={st.label} />
                  ))}
                </datalist>
              </div>
              <ABtn variant="primary">Apply</ABtn>
              <p className="text-xs text-muted sm:col-span-3">
                Delete removes the chosen contacts with their notes and follow-ups.
                Bookings stay in the calendar and app accounts are not touched. It cannot
                be undone.
              </p>
            </div>
            <Table
              head={["", "Name", "Stage", "Source", "Phone", "Tags", "Last activity"]}
            >
              {list.slice((pageNo - 1) * PER_PAGE, pageNo * PER_PAGE).map((c) => (
                <tr key={c.id}>
                  <td className={td}>
                    <input
                      type="checkbox"
                      name="ids"
                      value={c.id}
                      aria-label={`Select ${contactName(c)}`}
                      className="size-5 accent-brand"
                    />
                  </td>
                  <td className={td}>
                    <Link
                      href={`${leadHref}${c.id}`}
                      scroll={false}
                      className="font-bold text-brand underline"
                    >
                      {contactName(c)}
                    </Link>
                    <span className="block text-xs text-muted">{c.email}</span>
                  </td>
                  <td className={td}>
                    <Status tone={STAGE_TONE[c.stage] ?? "mute"}>
                      {stageLabel(c.stage)}
                    </Status>
                  </td>
                  <td className={td}>{sourceLabel(c.source)}</td>
                  <td className={td}>
                    {c.phone ? (
                      <a className="underline" href={`tel:${c.phone}`}>
                        {c.phone}
                      </a>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className={td}>{(tagsOf.get(c.id) ?? []).join(", ") || "-"}</td>
                  <td className={td}>{ago(c.last_activity_at)}</td>
                </tr>
              ))}
            </Table>
          </form>
          {pages > 1 ? (
            <nav
              aria-label="Pages"
              className="mt-3 flex flex-wrap items-center gap-2 text-sm"
            >
              {pageNo > 1 ? (
                <Link
                  className="font-bold text-brand underline"
                  href={`${here}&page=${pageNo - 1}`}
                >
                  ← Previous
                </Link>
              ) : null}
              <span className="text-muted">
                Page {pageNo} of {pages}
              </span>
              {pageNo < pages ? (
                <Link
                  className="font-bold text-brand underline"
                  href={`${here}&page=${pageNo + 1}`}
                >
                  Next →
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Panel>
      )}

      <Panel title="Add a contact" className="scroll-mt-20">
        <form id="add" action={createContact} className="grid gap-3 md:grid-cols-2">
          <label className="text-xs font-bold text-brand">
            First name
            <input
              name="first_name"
              maxLength={80}
              className={`${aInput} mt-1 font-normal`}
            />
          </label>
          <label className="text-xs font-bold text-brand">
            Last name
            <input
              name="last_name"
              maxLength={80}
              className={`${aInput} mt-1 font-normal`}
            />
          </label>
          <label className="text-xs font-bold text-brand">
            Phone
            <input
              name="phone"
              type="tel"
              maxLength={40}
              className={`${aInput} mt-1 font-normal`}
            />
          </label>
          <label className="text-xs font-bold text-brand">
            Email (optional)
            <input
              name="email"
              type="email"
              maxLength={200}
              className={`${aInput} mt-1 font-normal`}
            />
          </label>
          <label className="text-xs font-bold text-brand">
            Where they came from
            <select
              name="source"
              defaultValue="instagram"
              className={`${aInput} mt-1 font-normal`}
            >
              {CRM_SOURCES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-brand">
            Goal (optional)
            <input
              name="goal"
              maxLength={1000}
              className={`${aInput} mt-1 font-normal`}
            />
          </label>
          <label className="text-xs font-bold text-brand md:col-span-2">
            May we email them? (Canada&apos;s anti-spam law)
            <select
              name="permission"
              defaultValue="none"
              className={`${aInput} mt-1 font-normal`}
            >
              <option value="none">Not yet (no marketing emails)</option>
              <option value="express">Yes, they agreed to get our emails</option>
              <option value="enquiry">They asked about our services (6 months)</option>
              <option value="customer">They are a client (2 years)</option>
            </select>
          </label>
          <label className="text-xs font-bold text-brand md:col-span-2">
            First note (optional)
            <textarea
              name="note"
              rows={2}
              maxLength={4000}
              className={`${aInput} mt-1 py-2 font-normal`}
            />
          </label>
          <div className="md:col-span-2">
            <ABtn variant="primary">Add contact</ABtn>
          </div>
        </form>
      </Panel>

      {openLead ? (
        <LeadModal closeHref={here}>
          <LeadDetail
            id={openLead}
            base={`${leadHref}${openLead}`}
            close={here}
            sp={{
              saved: sp.saved,
              error: sp.error,
              booked: sp.booked,
              book_error: sp.book_error,
            }}
            inModal
          />
        </LeadModal>
      ) : null}
    </>
  );
}
