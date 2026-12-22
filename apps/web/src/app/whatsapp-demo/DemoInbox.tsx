"use client";

import { useEffect, useRef, useState } from "react";
import { aInput, chipCls } from "@/components/admin/ui";

type Msg = {
  id: string;
  out: boolean;
  body: string;
  at: number;
  kind?: "text" | "image" | "audio" | "template";
  status?: "sending" | "sent" | "delivered" | "read";
};
type Thread = {
  id: string;
  name: string;
  number: string;
  status: "open" | "done";
  unread: number;
  lastInboundAt: number | null;
  messages: Msg[];
};
type Template = { name: string; language: string; body: string; params: number };

const H = 3_600_000;
const TEMPLATES: Template[] = [
  {
    name: "consult_follow_up",
    language: "en",
    params: 1,
    body: "Hi {{1}}, thanks for asking about training at Chardikala Fitness. Would you like to book a free 15-minute call with Coach Chanveer?",
  },
  {
    name: "class_reminder",
    language: "en",
    params: 2,
    body: "Hi {{1}}, a reminder that your session is on {{2}}. Reply here if you need to move it.",
  },
  {
    name: "welcome_back",
    language: "en",
    params: 0,
    body: "Hi, it has been a while. We would love to see you back at Chardikala Fitness. Reply here to restart.",
  },
];

function seed(now: number): Thread[] {
  return [
    {
      id: "d1",
      name: "Alex Sample",
      number: "+1 555-0101",
      status: "open",
      unread: 1,
      lastInboundAt: now - 2 * H,
      messages: [
        {
          id: "d1a",
          out: false,
          body: "Hi! I saw your reel. Do you run classes for beginners?",
          at: now - 2.2 * H,
        },
        {
          id: "d1b",
          out: true,
          body: "Hi Alex, yes we do. Our Start Here program is free in the app.",
          at: now - 2.1 * H,
          status: "read",
        },
        {
          id: "d1c",
          out: false,
          body: "Great. How long are the sessions, and is there parking?",
          at: now - 2 * H,
        },
      ],
    },
    {
      id: "d2",
      name: "Sam Example",
      number: "+1 555-0102",
      status: "open",
      unread: 0,
      lastInboundAt: now - 3 * 24 * H,
      messages: [
        {
          id: "d2a",
          out: false,
          body: "Can I move my consultation to next week?",
          at: now - 3 * 24 * H,
        },
        {
          id: "d2b",
          out: true,
          body: "Of course. Which day suits you?",
          at: now - 3 * 24 * H + 600_000,
          status: "delivered",
        },
      ],
    },
    {
      id: "d3",
      name: "Jordan Demo",
      number: "+1 555-0103",
      status: "done",
      unread: 0,
      lastInboundAt: now - 20 * H,
      messages: [
        {
          id: "d3a",
          out: false,
          body: "Here is the photo of my meal for today.",
          at: now - 20 * H,
          kind: "image",
        },
        {
          id: "d3b",
          out: false,
          body: "Voice note: 0:12",
          at: now - 19.9 * H,
          kind: "audio",
        },
        {
          id: "d3c",
          out: true,
          body: "Thank you Jordan, that looks great. Keep it up.",
          at: now - 19.5 * H,
          status: "read",
        },
      ],
    },
  ];
}

const time = (ms: number) =>
  new Date(ms).toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const tick = (s?: Msg["status"]) =>
  ({ sending: "…", sent: "✓", delivered: "✓✓", read: "✓✓ read" })[s ?? "sent"] ?? "";
const windowLeft = (last: number | null, now: number) => {
  if (last === null) return null;
  const left = last + 24 * H - now;
  if (left <= 0) return null;
  const h = Math.floor(left / H);
  const m = Math.floor((left % H) / 60_000);
  return h ? `${h} h ${m} min left` : `${m} min left`;
};

/** A practice inbox for Meta's reviewers. Everything stays in this browser tab. */
export function DemoInbox() {
  const [now, setNow] = useState(() => Date.now());
  const [threads, setThreads] = useState<Thread[]>(() => seed(Date.now()));
  const [f, setF] = useState<"open" | "done" | "all">("open");
  const [q, setQ] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [tpl, setTpl] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    const pending = timers.current;
    return () => {
      window.clearInterval(id);
      pending.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const shown = threads
    .filter((t) => (f === "all" ? true : t.status === f))
    .filter((t) => {
      const s = q.trim().toLowerCase();
      return (
        !s ||
        t.name.toLowerCase().includes(s) ||
        t.number.replace(/\D/g, "").includes(s.replace(/\D/g, "") || "x")
      );
    });
  const cur = threads.find((t) => t.id === current) ?? null;
  const open = cur ? windowLeft(cur.lastInboundAt, now) !== null : false;
  const unreadChats = threads.filter((t) => t.unread > 0).length;
  const chosen = TEMPLATES.find((t) => `${t.name}|${t.language}` === tpl) ?? null;

  const choose = (id: string) => {
    setCurrent(id);
    setText("");
    setFlash(null);
    setThreads((all) => all.map((t) => (t.id === id ? { ...t, unread: 0 } : t)));
  };

  /** Adds an outgoing message and walks it from sent to delivered to read, like WhatsApp does. */
  const addOut = (threadId: string, body: string, kind: Msg["kind"]) => {
    const id = `m${Date.now()}`;
    const at = Date.now();
    const set = (status: Msg["status"]) =>
      setThreads((all) =>
        all.map((t) =>
          t.id === threadId
            ? {
                ...t,
                messages: t.messages.map((m) => (m.id === id ? { ...m, status } : m)),
              }
            : t,
        ),
      );
    setThreads((all) =>
      all.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: [
                ...t.messages,
                { id, out: true, body, at, kind, status: "sending" },
              ],
            }
          : t,
      ),
    );
    timers.current.push(
      window.setTimeout(() => set("sent"), 600),
      window.setTimeout(() => set("delivered"), 2200),
      window.setTimeout(() => set("read"), 5000),
    );
  };

  const send = () => {
    if (!cur || !open || !text.trim()) return;
    addOut(cur.id, text.trim(), "text");
    setText("");
    setFlash("Sent (practice only: nothing went to WhatsApp).");
  };
  const sendTemplate = () => {
    if (!cur || !chosen) return;
    const blanks = Array.from(
      { length: chosen.params },
      (_, i) => params[i]?.trim() ?? "",
    );
    if (blanks.some((b) => !b)) {
      setFlash("Fill in every blank in the template.");
      return;
    }
    const body = chosen.body.replace(
      /\{\{(\d)\}\}/g,
      (_, n: string) => blanks[Number(n) - 1] ?? "",
    );
    addOut(cur.id, body, "template");
    setTpl("");
    setParams([]);
    setFlash("Template sent (practice only: nothing went to WhatsApp).");
  };
  const toggleDone = () =>
    cur &&
    setThreads((all) =>
      all.map((t) =>
        t.id === cur.id ? { ...t, status: t.status === "done" ? "open" : "done" } : t,
      ),
    );

  return (
    <>
      <div>
        <h1 className="font-display text-[28px] leading-tight text-brand md:text-[32px]">
          WhatsApp
        </h1>
        <p className="mt-1 max-w-[68ch] text-[15px] text-muted">
          Every WhatsApp chat with CK in one place. Replies go out from the CK WhatsApp
          number.
        </p>
      </div>
      <p
        role="status"
        className="rounded-[10px] bg-[#f6efd6] px-4 py-3 text-[15px] font-semibold text-[#6f5712]"
      >
        Practice copy for reviewers. The chats below are made up and stay in this browser
        tab: nothing is read from or sent to WhatsApp, and no real customer data is shown.
        The real inbox is Admin &gt; WhatsApp, open only to CK owners, admins and coaches.
      </p>
      {flash ? (
        <p
          role="status"
          className="rounded-[10px] bg-success-soft px-4 py-3 text-[15px] font-semibold text-[#14613a]"
        >
          {flash}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <section className="rounded-2xl border border-[#e3e5ee] bg-white p-3">
          <div className="mb-2 flex flex-wrap gap-1">
            {(["open", "done", "all"] as const).map((k) => (
              <button
                type="button"
                key={k}
                onClick={() => setF(k)}
                className={chipCls(f === k)}
              >
                {k === "open"
                  ? `Open${unreadChats ? ` · ${unreadChats} new` : ""}`
                  : k === "done"
                    ? "Done"
                    : "All"}
              </button>
            ))}
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or number"
            aria-label="Search name or number"
            className={`${aInput} mb-2`}
          />
          {shown.length ? (
            <ul className="divide-y divide-[#eef0f5]">
              {shown.map((t) => {
                const last = t.messages[t.messages.length - 1];
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => choose(t.id)}
                      className={`block w-full rounded-lg px-2 py-2.5 text-left ${cur?.id === t.id ? "bg-[#f1f4fa]" : "hover:bg-[#f9fafc]"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-sm ${t.unread ? "font-bold text-brand" : "font-semibold"}`}
                        >
                          {t.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted">
                          {time(last.at)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-muted">{last.body}</span>
                        {t.unread ? (
                          <span className="shrink-0 rounded-full bg-[#1f9d55] px-1.5 text-[11px] font-bold text-white">
                            {t.unread}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="p-2 text-sm text-muted">No chats here yet.</p>
          )}
        </section>

        <section className="min-h-[420px] rounded-2xl border border-[#e3e5ee] bg-white p-5">
          {cur ? (
            <div className="flex h-full flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef0f5] pb-3">
                <div>
                  <h2 className="font-display text-lg text-brand">{cur.name}</h2>
                  <p className="text-xs text-muted">{cur.number}</p>
                </div>
                <div className="flex items-center gap-2">
                  {open ? (
                    <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
                      Can reply: {windowLeft(cur.lastInboundAt, now)}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#f6efd6] px-2.5 py-1 text-xs font-bold text-[#6f5712]">
                      Template only (24 h passed)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={toggleDone}
                    className="inline-flex min-h-9 items-center rounded-[10px] border border-[#c9ccda] bg-white px-3 text-[13px] font-semibold text-brand"
                  >
                    {cur.status === "done" ? "Open again" : "Mark done"}
                  </button>
                </div>
              </div>
              <ol className="flex max-h-[520px] flex-col gap-2 overflow-y-auto pr-1">
                {cur.messages.map((m) => (
                  <li
                    key={m.id}
                    className={`flex ${m.out ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow-sm ${m.out ? "bg-[#dcf8c6] text-[#13261a]" : "bg-[#f1f4fa] text-brand"}`}
                    >
                      {m.kind === "image" ? (
                        <div className="mb-1 flex h-32 w-48 items-center justify-center rounded-lg bg-[#dfe3ee] text-xs text-muted">
                          Photo (example)
                        </div>
                      ) : null}
                      {m.kind === "audio" ? (
                        <div className="mb-1 flex h-9 w-48 items-center justify-center rounded-full bg-[#dfe3ee] text-xs text-muted">
                          ▶ Voice note (example)
                        </div>
                      ) : null}
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      <p className="mt-1 text-right text-[11px] opacity-70">
                        {m.kind === "template" ? "template · " : ""}
                        {time(m.at)} {m.out ? tick(m.status) : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className="space-y-2"
              >
                <label className="block">
                  <span className="sr-only">Your reply</span>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={4}
                    maxLength={4096}
                    disabled={!open}
                    placeholder={
                      open
                        ? "Write your reply…"
                        : "More than 24 hours since her last message: send a template below."
                    }
                    className={`${aInput} min-h-24 py-2`}
                  />
                </label>
                <button
                  type="submit"
                  disabled={!open || !text.trim()}
                  className="inline-flex min-h-10 items-center rounded-xl bg-[#1f9d55] px-4 text-xs font-bold text-white shadow-sm disabled:opacity-50"
                >
                  Send on WhatsApp
                </button>
              </form>
              <details className="rounded-xl bg-[#f7f8fb] p-3" open={!open}>
                <summary className="cursor-pointer text-xs font-bold text-brand">
                  Send a template{open ? "" : " (needed now)"}
                </summary>
                <div className="mt-2 space-y-2">
                  <select
                    value={tpl}
                    onChange={(e) => {
                      setTpl(e.target.value);
                      setParams([]);
                    }}
                    className={aInput}
                    aria-label="Approved template"
                  >
                    <option value="" disabled>
                      Choose an approved template…
                    </option>
                    {TEMPLATES.map((t) => (
                      <option key={t.name} value={`${t.name}|${t.language}`}>
                        {t.name} ({t.language})
                        {t.params ? ` · ${t.params} blank${t.params > 1 ? "s" : ""}` : ""}
                        : {t.body.slice(0, 70)}
                      </option>
                    ))}
                  </select>
                  {chosen
                    ? Array.from({ length: chosen.params }, (_, i) => (
                        <input
                          key={`${chosen.name}${i}`}
                          value={params[i] ?? ""}
                          onChange={(e) =>
                            setParams((p) => {
                              const n = [...p];
                              n[i] = e.target.value;
                              return n;
                            })
                          }
                          placeholder={`Blank {{${i + 1}}}`}
                          aria-label={`Blank ${i + 1}`}
                          className={aInput}
                        />
                      ))
                    : null}
                  <button
                    type="button"
                    onClick={sendTemplate}
                    disabled={!chosen}
                    className="inline-flex min-h-10 items-center rounded-xl bg-brand px-4 text-xs font-bold text-on-brand shadow-sm disabled:opacity-50"
                  >
                    Send template
                  </button>
                </div>
              </details>
            </div>
          ) : (
            <p className="text-sm text-muted">Choose a chat from the list.</p>
          )}
        </section>
      </div>
    </>
  );
}
