"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { rateAnswer } from "@/app/(app)/coach/actions";
import { CoachText } from "./CoachText";

export interface ChatMessage {
  id: string | null;
  role: "user" | "assistant";
  content: string;
  feedback?: 1 | -1 | null;
}

const SPARK =
  "M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 2.5zm6.5 11l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z";

function Avatar() {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-accent"
    >
      <svg viewBox="0 0 24 24" className="size-4 fill-current">
        <path d={SPARK} />
      </svg>
    </span>
  );
}

function Rating({ m, onRated }: { m: ChatMessage; onRated: (v: 1 | -1 | null) => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [thanks, setThanks] = useState(false);
  if (!m.id) return null;
  const rate = async (v: 1 | -1, text?: string) => {
    const next = m.feedback === v && !text ? null : v;
    onRated(next);
    await rateAnswer(m.id!, next ?? 0, text);
    if (next === -1 && !text) setAsking(true);
    else {
      setAsking(false);
      if (next) setThanks(true);
    }
  };
  const btn = (on: boolean) =>
    `flex size-8 items-center justify-center rounded-full ${on ? "bg-brand text-on-brand" : "text-muted hover:bg-page"}`;
  return (
    <div className="mt-1 flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Helpful"
          aria-pressed={m.feedback === 1}
          className={btn(m.feedback === 1)}
          onClick={() => rate(1)}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-4 fill-none stroke-current"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M7 11v9H4v-9h3zm0 0l4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 6.5a2 2 0 0 1-2 1.7H7" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Not helpful"
          aria-pressed={m.feedback === -1}
          className={btn(m.feedback === -1)}
          onClick={() => rate(-1)}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-4 rotate-180 fill-none stroke-current"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M7 11v9H4v-9h3zm0 0l4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 6.5a2 2 0 0 1-2 1.7H7" />
          </svg>
        </button>
        {thanks ? (
          <span className="text-xs text-muted">Thanks. Coach learns from this.</span>
        ) : null}
      </div>
      {asking ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void rate(-1, note || "(no note)");
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="What was wrong or missing?"
            aria-label="What was wrong or missing?"
            className="min-h-10 min-w-0 flex-1 rounded-xl border-2 border-line bg-surface px-3 text-sm"
          />
          <button
            type="submit"
            className="min-h-10 rounded-xl bg-brand px-3 text-xs font-bold text-on-brand"
          >
            Send
          </button>
        </form>
      ) : null}
    </div>
  );
}

export function CoachChat({
  firstName,
  initialConversationId,
  initialMessages,
  starters,
  left,
  page,
}: {
  firstName: string;
  initialConversationId: string | null;
  initialMessages: ChatMessage[];
  starters: string[];
  left: number | null;
  page: string | null;
}) {
  const [convo, setConvo] = useState(initialConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(left);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  const patchLast = (fn: (m: ChatMessage) => ChatMessage) =>
    setMessages((list) => {
      const copy = [...list];
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setError("");
    setText("");
    setBusy(true);
    setStatus("Thinking");
    setMessages((list) => [
      ...list,
      { id: null, role: "user", content: question },
      { id: null, role: "assistant", content: "" },
    ]);
    try {
      const res = await fetch("/api/coach/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, conversationId: convo, page }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as {
          error?: string;
          consent?: boolean;
        };
        if (j.consent) {
          window.location.reload();
          return;
        }
        throw new Error(j.error ?? "Coach could not answer just now. Please try again.");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as {
            t: string;
            text?: string;
            id?: string | null;
            conversationId?: string;
          };
          if (ev.t === "start" && ev.conversationId) {
            setConvo(ev.conversationId);
            window.history.replaceState(null, "", `/coach?c=${ev.conversationId}`);
          } else if (ev.t === "status") setStatus(ev.text ?? "");
          else if (ev.t === "delta") {
            setStatus("");
            patchLast((m) => ({ ...m, content: m.content + (ev.text ?? "") }));
          } else if (ev.t === "done") {
            patchLast((m) => ({ ...m, id: ev.id ?? null, content: m.content.trim() }));
            setRemaining((r) => (r == null ? r : Math.max(0, r - 1)));
          } else if (ev.t === "error") throw new Error(ev.text);
        }
      }
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
      // Drop the empty answer bubble and give her the question back.
      setMessages((list) =>
        list.length && !list[list.length - 1].content ? list.slice(0, -2) : list,
      );
      setText(question);
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  function newChat() {
    setConvo(null);
    setMessages([]);
    setError("");
    window.history.replaceState(null, "", "/coach");
    box.current?.focus();
  }

  const empty = messages.length === 0;

  return (
    <div className="flex flex-col gap-3 pb-40 md:pb-28">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex gap-3">
          <Link
            href="/coach/history"
            className="font-semibold text-brand underline-offset-2 hover:underline"
          >
            Your chats
          </Link>
          <Link
            href="/coach/memory"
            className="font-semibold text-brand underline-offset-2 hover:underline"
          >
            What Coach remembers
          </Link>
        </div>
        {!empty ? (
          <button
            type="button"
            onClick={newChat}
            className="rounded-full border-2 border-line px-3 py-1 font-bold text-brand"
          >
            New chat
          </button>
        ) : null}
      </div>

      {empty ? (
        <section className="rounded-card bg-brand p-5 text-on-brand">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent">
              <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
                <path d={SPARK} />
              </svg>
            </span>
            <div>
              <p className="font-display text-xl">
                Hi {firstName}, I&apos;m your CK Coach.
              </p>
              <p className="text-xs opacity-80">
                I know every CK training and your progress.
              </p>
            </div>
          </div>
          <p className="mt-3 text-sm opacity-90">
            Ask me about your workouts, food, BMI, your cycle, pregnancy and postpartum,
            menopause, motivation, or anything about your body and training.
          </p>
        </section>
      ) : null}

      {empty ? (
        <div className="flex flex-col gap-2">
          {starters.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void ask(s)}
              className="rounded-card border border-line bg-surface px-4 py-3 text-left text-sm font-semibold text-brand hover:border-brand"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      <ol className="flex flex-col gap-4" aria-live="polite">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <li
              key={i}
              className="ml-10 self-end rounded-[20px] rounded-br-md bg-brand px-4 py-2.5 text-[15px] text-on-brand"
            >
              {m.content}
            </li>
          ) : (
            <li key={i} className="mr-4 flex gap-2">
              <Avatar />
              <div className="min-w-0 flex-1">
                <div className="rounded-[20px] rounded-tl-md border border-line bg-surface px-4 py-3">
                  {m.content ? (
                    <CoachText text={m.content} />
                  ) : (
                    <p className="flex items-center gap-2 text-sm text-muted">
                      <span className="inline-flex gap-1" aria-hidden="true">
                        <span className="size-1.5 animate-pulse rounded-full bg-muted" />
                        <span className="size-1.5 animate-pulse rounded-full bg-muted [animation-delay:150ms]" />
                        <span className="size-1.5 animate-pulse rounded-full bg-muted [animation-delay:300ms]" />
                      </span>
                      {status || "Thinking"}…
                    </p>
                  )}
                  {m.content && busy && i === messages.length - 1 && status ? (
                    <p className="mt-2 text-xs text-muted">{status}…</p>
                  ) : null}
                </div>
                {!busy || i < messages.length - 1 ? (
                  <Rating
                    m={m}
                    onRated={(v) =>
                      setMessages((list) =>
                        list.map((x, j) => (j === i ? { ...x, feedback: v } : x)),
                      )
                    }
                  />
                ) : null}
              </div>
            </li>
          ),
        )}
      </ol>
      {error ? (
        <p
          role="alert"
          className="rounded-card bg-surface p-3 text-xs font-semibold text-danger"
        >
          {error}
        </p>
      ) : null}
      <div ref={end} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
        className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl flex-col gap-1 rounded-[24px] border border-line bg-surface p-2 shadow-[0_8px_24px_rgba(20,21,46,0.18)] md:bottom-4 md:left-60 md:max-w-2xl"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void ask(text);
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder="Ask Coach anything…"
            aria-label="Your question for Coach"
            className="max-h-32 min-h-11 flex-1 resize-none rounded-[18px] bg-page px-4 py-2.5 text-base"
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            aria-label="Send"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5 fill-none stroke-current"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>
        <p className="px-3 text-[10px] text-muted">
          AI coach, not medical advice.
          {remaining != null ? ` ${remaining} questions left today.` : ""}
        </p>
      </form>
    </div>
  );
}
