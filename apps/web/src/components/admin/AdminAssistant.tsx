"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  coachBlocks,
  whatsappLink,
  type CoachInline,
  type InboxItem,
  type WeeklyPlan,
} from "@ck/core";
import {
  applyAssistantChange,
  dismissReadyReply,
  loadReadyReplies,
  loadWeeklyPlan,
  makeWeeklyPlan,
  sendReadyReply,
  rateAssistantAnswer,
  scheduleAssistantEmail,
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
      when?: string;
    }
  | { kind: "change"; token: string; summary: string; count: number }
  | {
      kind: "email";
      id: string;
      name: string;
      subject: string;
      who: string;
      count: number;
      unconfirmed?: number;
      at?: string;
      when?: string;
    };
type Msg = {
  role: "user" | "assistant";
  content: string;
  cards?: Card[];
  error?: boolean;
  rated?: "helpful" | "wrong";
};

const KEY = "ck-admin-assistant";
const SEEN = "ck-admin-assistant-seen";
const BRIEF = "ck-admin-assistant-brief";
type Brief = { line: string | null; hours: number; ready: number; at: number };
const STARTERS = [
  "Any new enquiries or sign-ups this week?",
  "How did the last 7 days go?",
  "Send a push to all members: our new winter program starts soon, check the app for more info",
  "Email free members about joining CK Membership before 31 December",
  "Email the people who signed up but did not finish setup",
  "How did our last email campaign do?",
  "Catch me up on the last 24 hours",
  "What's scheduled to go out?",
  "Reply to the help requests that are waiting",
  "Draft replies to this week's new enquiries",
  "How do I turn a lead into a client?",
];

/** What coaches, support and content staff can start with (how-to answers only). */
const STAFF_STARTERS = [
  "How do I answer a help request?",
  "How do I log a call from the call list?",
  "How do I block time in the calendar?",
  "How do I publish a training?",
  "Someone cannot sign in. What do I do?",
];

/** Helpful / Not right under an answer. A correction waits for an owner before it is used. */
function Rate({
  question,
  answer,
  rated,
  full,
  onRated,
}: {
  question: string;
  answer: string;
  rated?: "helpful" | "wrong";
  full: boolean;
  onRated: (r: "helpful" | "wrong") => void;
}) {
  const [fixing, setFixing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const small =
    "inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold text-brand";
  const send = async (kind: "helpful" | "wrong", fix = "") => {
    setBusy(true);
    try {
      const ok = await rateAssistantAnswer({ kind, question, answer, note: fix });
      if (!ok) throw new Error("not saved");
      onRated(kind);
      setFixing(false);
      setNote(
        kind === "helpful"
          ? "Thank you."
          : fix.trim()
            ? full
              ? "Saved. Approve it in Assistant learning and I will use it from then on."
              : "Thank you. An owner checks it, then I use it."
            : "Thank you. I will look at this one on Monday.",
      );
    } catch {
      setNote("That did not save. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  if (note || rated)
    return (
      <p role="status" className="mt-1 px-1 text-xs text-muted">
        {note ?? (rated === "helpful" ? "Marked helpful." : "Marked not right.")}
      </p>
    );
  return fixing ? (
    <div className="mt-2 grid gap-2 rounded-2xl bg-white p-3 ring-1 ring-[#dfe3ec]">
      <label className="grid gap-1 text-xs font-bold text-brand">
        What should it have said?
        <span className="font-medium text-muted">
          Please leave out member names and details.
        </span>
        <textarea
          rows={3}
          autoFocus
          maxLength={1500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-xl border border-[#dfe3ec] px-3 py-2 text-sm font-medium"
        />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => send("wrong", text)}
          className={`${small} bg-brand !text-on-brand`}
        >
          {text.trim() ? "Save the correction" : "Just mark it not right"}
        </button>
        <button type="button" onClick={() => setFixing(false)} className={small}>
          Cancel
        </button>
      </div>
    </div>
  ) : (
    <div className="mt-1.5 flex gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => send("helpful")}
        className={`${small} bg-[#e9ebf3] hover:bg-[#dfe2ec]`}
      >
        Helpful
      </button>
      <button
        type="button"
        onClick={() => setFixing(true)}
        className={`${small} bg-[#e9ebf3] hover:bg-[#dfe2ec]`}
      >
        Not right
      </button>
    </div>
  );
}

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

type Ask = {
  question: string;
  yes: string;
  fn: () => Promise<{ ok: boolean; text: string }>;
};

function ActionCard({ card }: { card: Card }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (
    fn: () => Promise<{ ok: boolean; text: string }>,
    final: boolean,
  ) => {
    setAsk(null);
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
  const ghost = `${btn} border border-[#dfe3ec] bg-white text-brand`;
  const people = `${card.count} ${card.count === 1 ? "person" : "people"}`;
  const when = card.kind === "change" ? undefined : card.when;

  // The main button, and what it asks before doing anything.
  const main: (Ask & { label: string }) | null =
    card.kind === "change"
      ? {
          label: "Apply",
          question: "Make this change now?",
          yes: "Yes, apply it",
          fn: () => applyAssistantChange(card.token),
        }
      : card.kind === "push"
        ? {
            label: when ? `Schedule for ${when}` : "Send push",
            question: when ? `Schedule it for ${when}?` : `Send to ${people} now?`,
            yes: when ? "Yes, schedule it" : "Yes, send it",
            fn: () => sendAssistantPush(card.token),
          }
        : card.at && when
          ? {
              label: `Schedule for ${when}`,
              question: `Schedule it for ${when}?`,
              yes: "Yes, schedule it",
              fn: () => scheduleAssistantEmail(card.id, card.at!),
            }
          : {
              label: "Send now",
              question: `Send to ${people} now?`,
              yes: "Yes, send it",
              fn: () => sendAssistantEmail(card.id),
            };

  return (
    <div className="mt-2 rounded-2xl border border-[#dfe3ec] bg-white p-3 shadow-sm">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
        {card.kind === "change"
          ? "Change, waiting for your OK"
          : card.kind === "push"
            ? when
              ? "Push notification, ready to schedule"
              : "Push notification, ready to send"
            : when
              ? "Email draft, ready to schedule"
              : "Email draft, ready to send"}
      </p>
      {card.kind === "change" ? (
        <div className="mt-2 rounded-xl bg-[#f3f5f9] p-3">
          <p className="text-sm font-semibold text-brand">{card.summary}</p>
        </div>
      ) : card.kind === "push" ? (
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
      {card.kind === "change" ? null : (
        <p className="mt-2 text-sm">
          Goes to <b className="text-brand">{card.count}</b>{" "}
          {card.count === 1 ? "person" : "people"}
          {when ? " (counted now; checked again when it goes out)" : ""}: {card.who}.
          {card.kind === "email" && card.unconfirmed
            ? ` ${card.unconfirmed} more never confirmed their email and are not included.`
            : ""}
        </p>
      )}
      {state === "done" ? null : ask ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{ask.question}</span>
          <button
            type="button"
            className={`${btn} bg-accent text-brand`}
            onClick={() => run(ask.fn, true)}
          >
            {ask.yes}
          </button>
          <button type="button" className={ghost} onClick={() => setAsk(null)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={
              state === "busy" || (card.kind !== "change" && card.count === 0 && !when)
            }
            className={`${btn} bg-brand text-on-brand`}
            onClick={() => setAsk(main)}
          >
            {state === "busy" ? "Working..." : main.label}
          </button>
          {card.kind === "push" ? (
            <button
              type="button"
              disabled={state === "busy"}
              className={ghost}
              onClick={() => run(() => testAssistantPush(card.token), false)}
            >
              Test on my phone
            </button>
          ) : null}
          {card.kind === "email" && when ? (
            <button
              type="button"
              disabled={state === "busy" || card.count === 0}
              className={ghost}
              onClick={() =>
                setAsk({
                  question: `Send to ${people} now instead?`,
                  yes: "Yes, send it now",
                  fn: () => sendAssistantEmail(card.id),
                })
              }
            >
              Send now instead
            </button>
          ) : null}
          {card.kind === "email" ? (
            <Link href={`/admin/emails/${card.id}/edit`} className={ghost}>
              Open the draft
            </Link>
          ) : null}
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

/** A reply the assistant drafted on its own: change the words, then send, or dismiss. */
function ReadyCard({ item, onDone }: { item: InboxItem; onDone: () => void }) {
  const [subject, setSubject] = useState(item.subject ?? "");
  const [body, setBody] = useState(item.body);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const btn =
    "inline-flex min-h-9 items-center rounded-full px-4 text-xs font-bold disabled:opacity-50";
  const ghost = `${btn} border border-[#dfe3ec] bg-white text-brand`;
  const how =
    item.channel === "email"
      ? "Email reply"
      : item.channel === "whatsapp"
        ? "WhatsApp reply (she left only a phone number)"
        : item.channel === "coach"
          ? "Coach message in the app (bell and push)"
          : "Reply in the app (bell, push and a 'CK replied' email)";
  const run = async (fn: () => Promise<{ ok: boolean; text: string }>) => {
    setBusy(true);
    try {
      const r = await fn();
      setNote(r);
      if (r.ok) setTimeout(onDone, 1500);
    } catch {
      setNote({ ok: false, text: "That did not go through. Please try again." });
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  const wa = item.channel === "whatsapp" ? whatsappLink(item.phone, body) : null;
  return (
    <div className="rounded-2xl border border-accent/50 bg-white p-3 shadow-sm">
      <p className="text-sm font-bold text-brand">{item.title}</p>
      <p className="mt-1 rounded-xl bg-[#f3f5f9] px-3 py-2 text-xs text-muted">
        &ldquo;{item.context}&rdquo;
      </p>
      <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-muted">
        {how}
      </p>
      {item.channel === "email" ? (
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-label="Subject"
          className="mt-1 w-full rounded-xl border border-[#dfe3ec] px-3 py-2 text-sm font-semibold"
        />
      ) : null}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={Math.min(10, Math.max(4, body.split("\n").length + 1))}
        aria-label="Reply"
        className="mt-1 w-full rounded-xl border border-[#dfe3ec] px-3 py-2 text-sm"
      />
      {confirm ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Send this reply now?</span>
          <button
            type="button"
            disabled={busy}
            className={`${btn} bg-accent text-brand`}
            onClick={() => run(() => sendReadyReply(item.id, { subject, body }))}
          >
            Yes, send it
          </button>
          <button type="button" className={ghost} onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {item.channel === "whatsapp" ? (
            wa ? (
              <a
                href={wa}
                target="_blank"
                rel="noreferrer"
                className={`${btn} bg-[#1F8A4C] text-white`}
                onClick={() => run(() => sendReadyReply(item.id, { body }))}
              >
                Open WhatsApp
              </a>
            ) : null
          ) : (
            <button
              type="button"
              disabled={busy || !body.trim()}
              className={`${btn} bg-brand text-on-brand`}
              onClick={() => setConfirm(true)}
            >
              {busy ? "Working..." : "Send"}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className={ghost}
            onClick={() => run(dismissReadyReply.bind(null, item.id))}
          >
            Dismiss
          </button>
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

/**
 * The Admin assistant: a chat button on every admin page. Owners and admins get everything; other
 * staff (`full` is false) get how-to answers from the staff guides.
 */
export function AdminAssistant({ full }: { full: boolean }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [ready, setReady] = useState<InboxItem[]>([]);
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [planDone, setPlanDone] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const [canTalk, setCanTalk] = useState(false);
  const recog = useRef<{ stop: () => void } | null>(null);

  // A tap on the "Reply ready" notification opens /admin?assistant=1: open the chat at once.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("assistant") === "1")
      setOpen(true);
    setCanTalk("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  }, []);
  // Replies drafted on their own, fetched each time the chat opens.
  useEffect(() => {
    if (!open || !full) return;
    loadReadyReplies()
      .then((r) => {
        setReady(r);
        setBrief((b) => (b ? { ...b, ready: r.length } : b));
      })
      .catch(() => {});
    loadWeeklyPlan()
      .then((p) => {
        setPlan(p);
        if (p)
          try {
            const d = JSON.parse(localStorage.getItem(`ck-plan-done-${p.week}`) ?? "[]");
            setPlanDone(Array.isArray(d) ? d.map(String) : []);
          } catch {
            /* ignore */
          }
      })
      .catch(() => {});
  }, [open, full]);
  const doPlanItem = (title: string, request: string) => {
    if (plan) {
      const next = [...new Set([...planDone, title])];
      setPlanDone(next);
      try {
        localStorage.setItem(`ck-plan-done-${plan.week}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
    void ask(request);
  };
  const remakePlan = async () => {
    setPlanBusy(true);
    try {
      const p = await makeWeeklyPlan();
      if (p) setPlan(p);
    } finally {
      setPlanBusy(false);
    }
  };
  const doneReady = (id: string) => {
    setReady((r) => r.filter((i) => i.id !== id));
    setBrief((b) => (b ? { ...b, ready: Math.max(0, b.ready - 1) } : b));
    try {
      sessionStorage.removeItem(BRIEF);
    } catch {
      /* ignore */
    }
  };
  // Voice typing (the browser's own speech recognition; Chrome and Safari).
  const talk = () => {
    if (listening) {
      recog.current?.stop();
      return;
    }
    const W = window as unknown as Record<string, unknown>;
    const Ctor = (W.SpeechRecognition ?? W.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (e: {
            results: ArrayLike<ArrayLike<{ transcript: string }>>;
          }) => void;
          onend: () => void;
          onerror: () => void;
          start: () => void;
          stop: () => void;
        })
      | undefined;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "en-CA";
    r.interimResults = true;
    r.continuous = false;
    const before = text ? `${text.trim()} ` : "";
    r.onresult = (e) => {
      const said = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? "")
        .join("");
      setText(before + said);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recog.current = r;
    setListening(true);
    r.start();
  };

  // "Since your last visit": counts of what arrived since the assistant was last opened on this
  // browser. Checked at most every 5 minutes, so moving between admin pages stays quick.
  useEffect(() => {
    if (!full) return;
    try {
      let seen = localStorage.getItem(SEEN);
      if (!seen) {
        seen = new Date().toISOString();
        localStorage.setItem(SEEN, seen);
      }
      const cached = JSON.parse(sessionStorage.getItem(BRIEF) ?? "null") as Brief | null;
      if (cached && Date.now() - cached.at < 5 * 60_000) {
        setBrief(cached);
        return;
      }
      fetch(`/api/admin/assistant/brief?since=${encodeURIComponent(seen)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { line: string | null; hours: number; ready?: number } | null) => {
          if (!d) return;
          const b = { line: d.line, hours: d.hours, ready: d.ready ?? 0, at: Date.now() };
          sessionStorage.setItem(BRIEF, JSON.stringify(b));
          setBrief(b);
        })
        .catch(() => {});
    } catch {
      /* ignore */
    }
  }, [full]);
  const markSeen = () => {
    try {
      localStorage.setItem(SEEN, new Date().toISOString());
      sessionStorage.setItem(
        BRIEF,
        JSON.stringify({
          line: null,
          hours: 0,
          ready: brief?.ready ?? 0,
          at: Date.now(),
        } satisfies Brief),
      );
    } catch {
      /* ignore */
    }
  };
  const catchUp = () => {
    const hours = brief?.hours ?? 24;
    markSeen();
    setBrief((b) => (b ? { ...b, line: null } : b));
    void ask(
      `What's new in the last ${hours} hours? List the new enquiries, sign-ups, help requests and bookings, then suggest what I should do about each (and prepare replies where it makes sense).`,
    );
  };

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
          msgs.slice(-30).map((m) => ({
            role: m.role,
            content: m.content,
            error: m.error,
            rated: m.rated,
          })),
        ),
      );
    } catch {
      /* ignore */
    }
  }, [msgs]);
  // Follow the answer as it arrives (not when an older one is only rated).
  const lastText = msgs[msgs.length - 1]?.content.length ?? 0;
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [msgs.length, lastText, status]);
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
          className="admin-fab fixed bottom-[76px] right-4 z-30 inline-flex min-h-[52px] min-w-[52px] items-center justify-center gap-2 rounded-full bg-brand px-4 text-[15px] font-bold text-on-brand shadow-lg hover:bg-brand-soft md:bottom-6 md:right-6 md:px-6"
          aria-label={
            brief?.line ? `Open the CK assistant: ${brief.line}` : "Open the CK assistant"
          }
        >
          <span aria-hidden className="text-accent">
            ✦
          </span>
          <span className="hidden md:inline">Assistant</span>
          {brief?.line || brief?.ready ? (
            <span
              aria-hidden
              className="ml-1 inline-block size-2.5 rounded-full bg-accent ring-2 ring-white"
            />
          ) : null}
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
                {full
                  ? "Tell me what to do. Nothing is sent until you tap."
                  : "Ask me how anything in Admin works."}
              </p>
            </div>
            <Link
              href={full ? "/admin/assistant" : "/admin/guides"}
              onClick={() => setOpen(false)}
              aria-label={full ? "Assistant settings" : "Knowledge base"}
              title={full ? "Assistant settings" : "Knowledge base"}
              className="grid size-9 place-items-center rounded-full text-white/80 hover:bg-white/10"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor">
                <path d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6ZM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7Z" />
              </svg>
            </Link>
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
            {ready.length ? (
              <div className="mb-3 flex flex-col gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                  Ready for you ({ready.length})
                </p>
                {ready.map((item) => (
                  <ReadyCard
                    key={item.id}
                    item={item}
                    onDone={() => doneReady(item.id)}
                  />
                ))}
              </div>
            ) : null}
            {plan ? (
              <details
                className="group mb-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-[#2F8A4E]/40"
                open={planDone.length < plan.items.length || undefined}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
                    This week&apos;s plan ({planDone.length} of {plan.items.length} done)
                  </span>
                  <span className="text-xs font-bold text-[#2F8A4E] group-open:hidden">
                    Show
                  </span>
                </summary>
                {plan.intro ? (
                  <p className="mt-2 text-sm text-brand">{plan.intro}</p>
                ) : null}
                <ol className="mt-2 flex flex-col gap-1.5">
                  {plan.items.map((it, i) => {
                    const done = planDone.includes(it.title);
                    return (
                      <li key={it.title}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => doPlanItem(it.title, it.ask)}
                          className={`w-full rounded-xl px-3 py-2 text-left ring-1 disabled:opacity-50 ${done ? "bg-[#f0f8f2] ring-[#2F8A4E]/30" : "bg-[#f7f8fb] ring-[#dfe3ec] hover:ring-brand/40"}`}
                        >
                          <span className="block text-sm font-bold text-brand">
                            {done ? "✓ " : `${i + 1}. `}
                            {it.title}
                          </span>
                          {it.why ? (
                            <span className="block text-xs text-muted">{it.why}</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted">
                    Tap an item and I prepare it. Nothing goes out until you tap Send.
                  </p>
                  <button
                    type="button"
                    disabled={planBusy}
                    onClick={remakePlan}
                    className="text-xs font-bold text-brand underline disabled:opacity-50"
                  >
                    {planBusy ? "Making it..." : "Make it again"}
                  </button>
                </div>
              </details>
            ) : null}
            {brief?.line ? (
              <div className="mb-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-accent/50">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                  Since your last visit
                </p>
                <p className="mt-1 text-sm font-semibold text-brand">{brief.line}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={catchUp}
                    className="inline-flex min-h-9 items-center rounded-full bg-brand px-4 text-xs font-bold text-on-brand disabled:opacity-50"
                  >
                    Catch me up
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      markSeen();
                      setBrief((b) => (b ? { ...b, line: null } : b));
                    }}
                    className="inline-flex min-h-9 items-center rounded-full border border-[#dfe3ec] bg-white px-4 text-xs font-bold text-brand"
                  >
                    Later
                  </button>
                </div>
              </div>
            ) : null}
            {full && !plan ? (
              <button
                type="button"
                disabled={planBusy}
                onClick={remakePlan}
                className="mb-3 w-full rounded-2xl bg-white px-3 py-2.5 text-left text-sm font-bold text-[#2F8A4E] ring-1 ring-[#2F8A4E]/40 disabled:opacity-50"
              >
                {planBusy
                  ? "Making this week's plan (about 20 seconds)..."
                  : "Make this week's plan now (it also comes every Monday)"}
              </button>
            ) : null}
            {msgs.length === 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted">
                  {full
                    ? "Ask about numbers, members, leads and emails, how something works, or tell me to prepare a push or an email. You check and tap Send."
                    : "Ask how to do something. I answer from the staff guides and link the page. Looking people up and sending messages stays with owners and admins."}
                </p>
                {(full ? STARTERS : STAFF_STARTERS).map((s) => (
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
                      {m.content && !m.error && !(busy && i === msgs.length - 1) ? (
                        <Rate
                          question={msgs[i - 1]?.content ?? ""}
                          answer={m.content}
                          rated={m.rated}
                          full={full}
                          onRated={(rated) =>
                            setMsgs((all) =>
                              all.map((x, j) => (j === i ? { ...x, rated } : x)),
                            )
                          }
                        />
                      ) : null}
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
              placeholder={
                full
                  ? "e.g. Push all members: winter program starts soon"
                  : "e.g. How do I block a holiday?"
              }
              className="min-h-11 flex-1 resize-none rounded-2xl border border-[#dfe3ec] px-3 py-2 text-sm"
              aria-label="Your request"
            />
            {canTalk ? (
              <button
                type="button"
                onClick={talk}
                aria-pressed={listening}
                aria-label={listening ? "Stop listening" : "Speak your request"}
                className={`grid size-11 shrink-0 place-items-center rounded-full ring-1 ${listening ? "animate-pulse bg-accent text-brand ring-accent" : "bg-white text-brand ring-[#dfe3ec]"}`}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="currentColor"
                >
                  <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
                </svg>
              </button>
            ) : null}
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
