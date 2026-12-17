import type { Metadata } from "next";
import Link from "next/link";
import { waDisplay, waWindowLeft, waWindowOpen } from "@ck/core";
import { ABtn, Flash, H1, Panel, Status, aInput, chipCls } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin";
import {
  WA_NO_CHAT,
  listWaTemplates,
  loadWaSettings,
  type WaMessage,
  type WaThread,
} from "@/lib/whatsapp";
import { deleteChat, sendTemplateWa, setThreadStatus } from "./actions";
import { ReplyBox } from "./ReplyBox";

export const metadata: Metadata = { title: "WhatsApp" };
export const dynamic = "force-dynamic";

const SUB =
  "Every WhatsApp chat with CK in one place. Replies go out from the CK WhatsApp number.";
const time = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const tick = (s: string) =>
  ({
    sending: "…",
    sent: "✓",
    delivered: "✓✓",
    read: "✓✓ read",
    failed: "not delivered",
  })[s] ?? "";
const who = (t: WaThread) => t.name || waDisplay(t.wa_id);

export default async function WhatsAppInbox({
  searchParams,
}: {
  searchParams: Promise<{
    t?: string;
    f?: string;
    q?: string;
    sent?: string;
    deleted?: string;
    error?: string;
    new?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db, roles } = await requireStaff(["owner", "admin", "coach"]);
  const canSetup = roles.some((r) => r === "owner" || r === "admin");
  const { row, missing } = await loadWaSettings(db);
  const setupLink = canSetup ? (
    <Link
      href="/admin/whatsapp/setup"
      className="text-sm font-semibold text-brand underline"
    >
      Connection settings
    </Link>
  ) : null;

  if (missing || !row?.phone_number_id)
    return (
      <>
        <H1 sub={SUB} right={setupLink}>
          WhatsApp
        </H1>
        <Panel title="Not connected yet">
          <p className="text-sm">
            {missing
              ? "Run SQL 0054 in Supabase first, then connect the CK WhatsApp number."
              : "Connect the CK WhatsApp Business number in the connection settings. Once it is on, every chat shows here with ready replies."}
          </p>
        </Panel>
      </>
    );

  const f = sp.f === "done" || sp.f === "all" ? sp.f : "open";
  let q = db
    .from("whatsapp_threads")
    .select("*")
    .gt("last_message_at", WA_NO_CHAT)
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (f !== "all") q = q.eq("status", f);
  const search = (sp.q ?? "").trim().slice(0, 60);
  if (search) {
    const digits = search.replace(/\D/g, "");
    q =
      digits.length >= 3
        ? q.ilike("wa_id", `%${digits}%`)
        : q.ilike("name", `%${search.replace(/[%_\\]/g, "")}%`);
  }
  const { data: threadRows } = await q;
  const threads = (threadRows ?? []) as WaThread[];
  const { count: unreadChats } = await db
    .from("whatsapp_threads")
    .select("id", { count: "exact", head: true })
    .gt("unread", 0);

  let current: WaThread | null = null;
  let messages: WaMessage[] = [];
  if (sp.t) {
    const { data } = await db
      .from("whatsapp_threads")
      .select("*")
      .eq("id", sp.t)
      .maybeSingle();
    current = (data as WaThread | null) ?? null;
    if (current) {
      const { data: m } = await db
        .from("whatsapp_messages")
        .select("*")
        .eq("thread_id", current.id)
        .order("created_at", { ascending: false })
        .limit(80);
      messages = ((m ?? []) as WaMessage[]).reverse();
      if (current.unread)
        await db.from("whatsapp_threads").update({ unread: 0 }).eq("id", current.id);
    }
  }
  const templates = current || sp.new ? await listWaTemplates(db) : null;
  const approved = templates?.ok
    ? templates.list.filter((t) => t.status === "APPROVED")
    : [];
  const open = current ? waWindowOpen(current.last_inbound_at) : false;
  const link = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ f, q: search || undefined, ...p }))
      if (v) u.set(k, v);
    return `/admin/whatsapp?${u}`;
  };

  const templateForm = (thread?: string) =>
    templates && !templates.ok ? (
      <p className="text-xs text-danger">Templates: {templates.error}</p>
    ) : approved.length ? (
      <form action={sendTemplateWa} className="space-y-2">
        {thread ? <input type="hidden" name="thread" value={thread} /> : null}
        <select name="template" className={aInput} required defaultValue="">
          <option value="" disabled>
            Choose an approved template…
          </option>
          {approved.map((t) => (
            <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
              {t.name} ({t.language})
              {t.params ? ` · ${t.params} blank${t.params > 1 ? "s" : ""}` : ""}:{" "}
              {t.body.slice(0, 70)}
            </option>
          ))}
        </select>
        {Array.from({ length: Math.max(0, ...approved.map((t) => t.params)) }, (_, i) => (
          <input
            key={i}
            name={`p${i + 1}`}
            placeholder={`Blank {{${i + 1}}} (if the template has it)`}
            className={aInput}
          />
        ))}
        <ABtn>Send template</ABtn>
      </form>
    ) : (
      <p className="text-xs text-muted">
        No approved templates yet. Create them in Meta WhatsApp Manager -&gt; Message
        templates (Meta approves them, usually within a day).
      </p>
    );

  return (
    <>
      <H1
        sub={SUB}
        right={
          <div className="flex items-center gap-3">
            <Link
              href={link({ new: "1" })}
              className="text-sm font-semibold text-brand underline"
            >
              + New chat
            </Link>
            {setupLink}
          </div>
        }
      >
        WhatsApp
      </H1>
      {!row.enabled ? (
        <Flash bad>
          WhatsApp is switched off: messages arrive but nothing can be sent. Switch it on
          in the connection settings.
        </Flash>
      ) : null}
      {sp.sent ? <Flash>Sent.</Flash> : null}
      {sp.deleted ? <Flash>Chat deleted.</Flash> : null}
      {sp.error ? <Flash bad>{sp.error}</Flash> : null}

      {sp.new && !current ? (
        <Panel title="Message someone first">
          <p className="mb-2 text-sm text-muted">
            WhatsApp only lets a business start a chat with an approved template (Meta
            charges for it). Once she replies, you can write freely for 24 hours.
          </p>
          <form action={sendTemplateWa} className="grid gap-2 md:grid-cols-2">
            <input
              name="to"
              placeholder="Her number, e.g. 604-555-0123"
              className={aInput}
              required
            />
            <input name="name" placeholder="Her name (optional)" className={aInput} />
            <div className="md:col-span-2">{templateForm()}</div>
          </form>
        </Panel>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <Panel className="p-3">
          <div className="mb-2 flex flex-wrap gap-1">
            {(["open", "done", "all"] as const).map((k) => (
              <Link key={k} href={`/admin/whatsapp?f=${k}`} className={chipCls(f === k)}>
                {k === "open"
                  ? `Open${unreadChats ? ` · ${unreadChats} new` : ""}`
                  : k === "done"
                    ? "Done"
                    : "All"}
              </Link>
            ))}
          </div>
          <form className="mb-2">
            <input type="hidden" name="f" value={f} />
            <input
              name="q"
              defaultValue={search}
              placeholder="Search name or number"
              className={aInput}
            />
          </form>
          {threads.length ? (
            <ul className="divide-y divide-[#eef0f5]">
              {threads.map((t) => (
                <li key={t.id}>
                  <Link
                    href={link({ t: t.id })}
                    className={`block rounded-lg px-2 py-2.5 ${current?.id === t.id ? "bg-[#f1f4fa]" : "hover:bg-[#f9fafc]"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm ${t.unread ? "font-bold text-brand" : "font-semibold"}`}
                      >
                        {who(t)}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted">
                        {time(t.last_message_at)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-muted">
                        {t.last_preview}
                      </span>
                      {t.unread ? (
                        <span className="shrink-0 rounded-full bg-[#1f9d55] px-1.5 text-[11px] font-bold text-white">
                          {t.unread}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-2 text-sm text-muted">No chats here yet.</p>
          )}
        </Panel>

        <Panel className="min-h-[420px]">
          {current ? (
            <div className="flex h-full flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef0f5] pb-3">
                <div>
                  <h2 className="font-display text-lg text-brand">{who(current)}</h2>
                  <p className="text-xs text-muted">
                    {waDisplay(current.wa_id)}
                    {current.contact_id ? (
                      <>
                        {" · "}
                        <Link
                          href={`/admin/leads?lead=${current.contact_id}`}
                          className="underline"
                        >
                          Open lead
                        </Link>
                      </>
                    ) : null}
                    {current.user_id ? (
                      <>
                        {" · "}
                        <Link
                          href={`/admin/users/${current.user_id}`}
                          className="underline"
                        >
                          App account
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {open ? (
                    <Status tone="ok">
                      Can reply: {waWindowLeft(current.last_inbound_at)}
                    </Status>
                  ) : (
                    <Status tone="warn">Template only (24 h passed)</Status>
                  )}
                  <form action={setThreadStatus}>
                    <input type="hidden" name="thread" value={current.id} />
                    <input
                      type="hidden"
                      name="status"
                      value={current.status === "done" ? "open" : "done"}
                    />
                    <ABtn>{current.status === "done" ? "Open again" : "Mark done"}</ABtn>
                  </form>
                </div>
              </div>
              <ol className="flex max-h-[520px] flex-col gap-2 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <li
                    key={m.id}
                    className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow-sm ${m.direction === "out" ? "bg-[#dcf8c6] text-[#13261a]" : "bg-[#f1f4fa] text-brand"}`}
                    >
                      {m.media_id && m.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/admin/whatsapp/media/${m.media_id}`}
                          alt="Photo she sent"
                          className="mb-1 max-h-64 rounded-lg"
                        />
                      ) : null}
                      {m.media_id && m.kind === "audio" ? (
                        <audio
                          controls
                          src={`/api/admin/whatsapp/media/${m.media_id}`}
                          className="mb-1 max-w-full"
                        />
                      ) : null}
                      {m.media_id && (m.kind === "document" || m.kind === "video") ? (
                        <a
                          href={`/api/admin/whatsapp/media/${m.media_id}`}
                          className="mb-1 block underline"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open {m.kind === "video" ? "video" : "file"}
                        </a>
                      ) : null}
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      <p className="mt-1 text-right text-[11px] opacity-70">
                        {m.source === "phone"
                          ? "from the phone · "
                          : m.source === "template"
                            ? "template · "
                            : ""}
                        {time(m.created_at)} {m.direction === "out" ? tick(m.status) : ""}
                      </p>
                      {m.error ? (
                        <p className="text-[11px] text-danger">{m.error}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
              <ReplyBox key={current.id} thread={current.id} open={open && row.enabled} />
              <details className="rounded-xl bg-[#f7f8fb] p-3">
                <summary className="cursor-pointer text-xs font-bold text-brand">
                  Send a template{open ? "" : " (needed now)"}
                </summary>
                <div className="mt-2">{templateForm(current.id)}</div>
              </details>
              {canSetup ? (
                <details className="rounded-xl p-3 ring-1 ring-[#f3c9c4]">
                  <summary className="cursor-pointer text-xs font-bold text-danger">
                    Delete this chat
                  </summary>
                  <form action={deleteChat} className="mt-2 flex flex-wrap gap-2">
                    <input type="hidden" name="thread" value={current.id} />
                    <input
                      name="confirm"
                      aria-label="Type DELETE to confirm"
                      placeholder="Type DELETE"
                      autoComplete="off"
                      className={`${aInput} max-w-[12rem]`}
                    />
                    <ABtn variant="danger">Delete for good</ABtn>
                  </form>
                  <p className="mt-2 text-xs text-muted">
                    Removes the messages here and on the lead&apos;s timeline. It cannot
                    be undone. The lead stays, and so does the chat in WhatsApp on the
                    phone.
                  </p>
                </details>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted">Choose a chat from the list.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
