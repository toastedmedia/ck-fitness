"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { coachBlocks, type CoachInline } from "@ck/core";
import {
  sendAssistantEmail,
  sendAssistantPush,
  testAssistantPush,
} from "@/app/admin/assistant-actions";

type Card =
  | {
      kind: "push";
      token: string;
      title: string;
      body: string;
      link: string | null;
      who: string;
      count: number;
    }
  | {
      kind: "email";
      id: string;
      name: string;
      subject: string;
      who: string;
      count: number;
      unconfirmed?: number;
    };
type Msg = {
  role: "user" | "assistant";
  content: string;
  cards?: Card[];
  error?: boolean;
};

const KEY = "ck-admin-assistant";
const STARTERS = [
  "Any new enquiries or sign-ups this week?",
  "How did the last 7 days go?",
  "Send a push to all members: our new winter program starts soon, check the app for more info",
  "Email free members about joining CK Membership before 31 December",
  "Email the people who signed up but did not finish setup",
  "How did our last email campaign do?",
];

function Inl({ parts }: { parts: CoachInline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.t === "b" ? (
          <b key={i} className="font-semibold text-brand">
            {p.v}
          </b>
        ) : p.t === "link" ? (
          <Link key={i} href={p.href} className="font-semibold text-brand underline">
            {p.v}
          </Link>
        ) : (
          <span key={i}>{p.v}</span>
        ),
      )}
    </>
  );
}

function Text({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {coachBlocks(text, true).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            <Inl parts={b.inline} />
          </p>
        ) : b.type === "h" ? (
          <p key={i} className="font-semibold text-brand">
            <Inl parts={b.inline} />
          </p>
        ) : (
          (() => {
            const L = b.type === "ul" ? "ul" : "ol";
            return (
              <L
                key={i}
                className={`${b.type === "ul" ? "list-disc" : "list-decimal"} space-y-1 pl-5`}
              >
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Inl parts={it} />
                  </li>
                ))}
              </L>
            );
          })()
        ),
      )}
    </div>
  );
}

function ActionCard({ card }: { card: Card }) {
  const [state, setState] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (
    fn: () => Promise<{ ok: boolean; text: string }>,
    final: boolean,
  ) => {
    setState("busy");
    try {
      const r = await fn();
      setNote(r);
      setState(final && r.ok ? "done" : "idle");
    } catch {
      setNote({ ok: false, text: "That did not go through. Please try again." });
      setState("idle");
    }
  };
  const btn =
    "inline-flex min-h-9 items-center rounded-full px-4 text-xs font-bold disabled:opacity-50";
  return (
    <div className="mt-2 rounded-2xl border border-[#dfe3ec] bg-white p-3 shadow-sm">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
        {card.kind === "push"
          ? "Push notification, ready to send"
          : "Email draft, ready to send"}
      </p>
      {card.kind === "push" ? (
        <div className="mt-2 rounded-xl bg-[#f3f5f9] p-3">
          <p className="text-sm font-bold text-brand">{card.title}</p>
          {card.body ? <p className="text-sm">{card.body}</p> : null}
          {card.link ? (
            <p className="mt-1 text-xs text-muted">Opens {card.link}</p>
          ) : null}
        </div>
      ) : (
        <div className="mt-2 rounded-xl bg-[#f3f5f9] p-3">
          <p className="text-xs text-muted">Subject</p>
          <p className="text-sm font-bold text-brand">{card.subject}</p>
        </div>
      )}
      <p className="mt-2 text-sm">
        Goes to <b className="text-brand">{card.count}</b>{" "}
        {card.count === 1 ? "person" : "people"}: {card.who}.
        {card.kind === "email" && card.unconfirmed
          ? ` ${card.unconfirmed} more never confirmed their email and are not included.`
          : ""}
      </p>
      {state === "done" ? null : state === "confirm" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">
            Send to {card.count} {card.count === 1 ? "person" : "people"} now?
          </span>
          <button
            type="button"
            className={`${btn} bg-accent text-brand`}
            onClick={() =>
              run(
                () =>
                  card.kind === "push"
                    ? sendAssistantPush(card.token)
                    : sendAssistantEmail(card.id),
                true,
              )
            }
          >
            Yes, send it
          </button>
          <button
            type="button"
            className={`${btn} border border-[#dfe3ec] bg-white text-brand`}
            onClick={() => setState("idle")}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={state === "busy" || card.count === 0}
            className={`${btn} bg-brand text-on-brand`}
            onClick={() => setState("confirm")}
          >
            {state === "busy"
              ? "Working..."
              : card.kind === "push"
                ? "Send push"
                : "Send now"}
          </button>
          {card.kind === "push" ? (
            <button
              type="button"
              disabled={state === "busy"}
              className={`${btn} border border-[#dfe3ec] bg-white text-brand`}
              onClick={() => run(() => testAssistantPush(card.token), false)}
            >
              Test on my phone
            </button>
          ) : (
            <Link
              href={`/admin/emails/${card.id}/edit`}
              className={`${btn} border border-[#dfe3ec] bg-white text-brand`}
            >
              Open the draft (preview, test, schedule)
            </Link>
          )}
        </div>
      )}
      {note ? (
        <p
          className={`mt-2 text-sm font-semibold ${note.ok ? "text-[#2F8A4E]" : "text-[#B3261E]"}`}
          role="status"
        >
          {note.text}
        </p>
      ) : null}
    </div>
  );
}

/** The Admin assistant: a chat button on every admin page (owners and admins). */
export function AdminAssistant() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
      if (Array.isArray(saved)) setMsgs(saved.slice(-30));
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    // Cards are not kept: a push can only be sent from the answer that prepared it.
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify(
          msgs
            .slice(-30)
            .map((m) => ({ role: m.role, content: m.content, error: m.error })),
        ),
      );
    } catch {
      /* ignore */
    }
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [msgs, status]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const history = msgs
      .filter((m) => !m.error && m.content)
      .map(({ role, content }) => ({ role, content }));
    setMsgs((m) => [
      ...m,
      { role: "user", content: question },
      { role: "assistant", content: "" },
    ]);
    setText("");
    setBusy(true);
    setStatus("Thinking");
    const patch = (f: (m: Msg) => Msg) =>
      setMsgs((all) => [...all.slice(0, -1), f(all[all.length - 1])]);
    try {
      const res = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, history }),
      });
      if (!res.ok || !res.body) throw new Error(String(res.status));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as
            | { t: "status"; text: string }
            | { t: "delta"; text: string }
            | { t: "card"; card: Card }
            | { t: "final"; text: string }
            | { t: "error"; text: string };
          if (ev.t === "status") setStatus(ev.text);
          else if (ev.t === "delta") {
            setStatus("");
            patch((m) => ({ ...m, content: m.content + ev.text }));
          } else if (ev.t === "card")
            patch((m) => ({ ...m, cards: [...(m.cards ?? []), ev.card] }));
          else if (ev.t === "final")
            patch((m) => ({ ...m, content: ev.text || m.content }));
          else if (ev.t === "error")
            patch((m) => ({ ...m, content: ev.text, error: true }));
        }
      }
    } catch {
      patch((m) => ({
        ...m,
        content: "That did not go through. Check the connection and try again.",
        error: true,
      }));
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  return (
    <>
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-on-brand shadow-lg ring-2 ring-accent/60"
          aria-label="Open the CK assistant"
        >
          <span aria-hidden>✦</span> Assistant
        </button>
      )}
      {open ? (
        <div
          role="dialog"
          aria-label="CK assistant"
          className="fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-black/10 md:inset-x-auto md:bottom-5 md:right-5 md:h-[min(720px,85dvh)] md:w-[440px] md:rounded-3xl"
        >
          <div className="flex items-center gap-3 bg-brand px-4 py-3 text-white">
            <span
              aria-hidden
              className="grid size-9 place-items-center rounded-full bg-accent font-bold text-brand"
            >
              ✦
            </span>
            <div className="flex-1">
              <p className="font-display text-base leading-tight">CK assistant</p>
              <p className="text-xs text-white/70">
                Tell me what to do. Nothing is sent until you tap.
              </p>
            </div>
            {msgs.length ? (
              <button
                type="button"
                onClick={() => setMsgs([])}
                className="rounded-full px-2 py-1 text-xs font-semibold text-white/80 hover:bg-white/10"
              >
                New chat
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="grid size-9 place-items-center rounded-full text-xl hover:bg-white/10"
            >
              ×
            </button>
          </div>
          <div ref={scroller} className="flex-1 overflow-y-auto bg-[#f7f8fb] px-4 py-4">
            {msgs.length === 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted">
                  Ask about numbers, members, leads and emails, or tell me to prepare a
                  push or an email. You check and tap Send.
                </p>
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="rounded-2xl bg-white px-3 py-2 text-left text-sm text-brand ring-1 ring-[#dfe3ec] hover:ring-brand/40"
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {msgs.map((m, i) =>
                  m.role === "user" ? (
                    <div
                      key={i}
                      className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand px-3 py-2 text-sm text-on-brand"
                    >
                      {m.content}
                    </div>
                  ) : (
                    <div key={i} className="max-w-[95%]">
                      {m.content ? (
                        <div
                          className={`rounded-2xl rounded-bl-md bg-white px-3 py-2 ring-1 ${m.error ? "ring-[#B3261E]/40 text-[#B3261E]" : "ring-[#dfe3ec]"}`}
                        >
                          <Text text={m.content} />
                        </div>
                      ) : null}
                      {m.cards?.map((c, j) => (
                        <ActionCard key={j} card={c} />
                      ))}
                    </div>
                  ),
                )}
                {status ? (
                  <p className="text-xs font-semibold text-muted" role="status">
                    {status}...
                  </p>
                ) : null}
              </div>
            )}
          </div>
          <form
            className="flex items-end gap-2 border-t border-[#e6e9f0] bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(text);
            }}
          >
            <textarea
              ref={input}
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void ask(text);
                }
              }}
              placeholder="e.g. Push all members: winter program starts soon"
              className="min-h-11 flex-1 resize-none rounded-2xl border border-[#dfe3ec] px-3 py-2 text-sm"
              aria-label="Your request"
            />
            <button
              type="submit"
              disabled={busy || !text.trim()}
              className="inline-flex min-h-11 items-center rounded-full bg-brand px-4 text-sm font-bold text-on-brand disabled:opacity-50"
            >
              {busy ? "..." : "Send"}
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
