"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COACH_PHOTO_MAX, splitFollowUps } from "@ck/core";
import { acceptCoachNotice, rateAnswer } from "@/app/(app)/coach/actions";
import { memberAccessHref } from "@/components/app/MemberAccessBar";
import { compressPhoto } from "@/lib/image-compress";
import { CoachText } from "./CoachText";

interface Msg {
  id: string | null;
  role: "user" | "assistant";
  content: string;
  feedback?: 1 | -1 | null;
  /** Previews of photos sent in this session (not kept after closing). */
  photos?: string[];
}
interface State {
  access: "open" | "locked" | "hidden";
  firstName: string;
  consent?: boolean;
  left?: number | null;
  starters?: string[];
  chats?: { id: string; title: string; updated_at: string }[];
  conversationId?: string | null;
  messages?: Msg[];
}
interface Photo {
  url: string;
  data: string;
}

const LAST = "ck-coach-last";
const SPARK =
  "M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 2.5zm6.5 11l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z";
const PHOTO_NOTE = /\n?\[Shared (\d) photos?\]\s*$/;

const remember = (id: string | null) => {
  try {
    if (id) localStorage.setItem(LAST, id);
    else localStorage.removeItem(LAST);
  } catch {
    /* fine without it */
  }
};
const recall = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};

function Spark({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} fill-current`} aria-hidden="true">
      <path d={SPARK} />
    </svg>
  );
}
function Avatar({ size = "size-8" }: { size?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-brand text-white`}
    >
      <Spark />
    </span>
  );
}

async function toBase64(file: File): Promise<Photo> {
  const blob = await compressPhoto(file, 1280, 0.8);
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Could not read the photo."));
    r.readAsDataURL(blob);
  });
  return { url: URL.createObjectURL(blob), data };
}

function Rating({ m, onRated }: { m: Msg; onRated: (v: 1 | -1 | null) => void }) {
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
    `flex size-7 items-center justify-center rounded-full ${on ? "bg-brand text-white" : "text-muted hover:bg-surface"}`;
  const thumb =
    "M7 11v9H4v-9h3zm0 0l4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 6.5a2 2 0 0 1-2 1.7H7";
  return (
    <div className="mt-1 flex flex-col gap-1.5 pl-1">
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
            className="size-3.5 fill-none stroke-current"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d={thumb} />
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
            className="size-3.5 rotate-180 fill-none stroke-current"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d={thumb} />
          </svg>
        </button>
        {thanks ? (
          <span className="text-[11px] text-muted">Thanks, Coach learns from this.</span>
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
            className="min-h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-3 text-sm"
          />
          <button
            type="submit"
            className="min-h-9 rounded-full bg-brand px-3 text-xs font-bold text-white"
          >
            Send
          </button>
        </form>
      ) : null}
    </div>
  );
}

/** The Ask Coach chat window: opens over the current page, never navigates away. */
export function CoachSheet({
  open,
  page,
  onClose,
  autoAsk = null,
  onAutoAsked,
}: {
  open: boolean;
  page: string | null;
  onClose: () => void;
  /** A question to send as soon as the window is ready (from an "Ask Coach about this" button). */
  autoAsk?: string | null;
  onAutoAsked?: () => void;
}) {
  const [state, setState] = useState<State | null>(null);
  const [view, setView] = useState<"chat" | "chats">("chat");
  const [convo, setConvo] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async (c: string | null) => {
    setError("");
    try {
      const res = await fetch(
        `/api/coach/state${c ? `?c=${encodeURIComponent(c)}` : ""}`,
        { cache: "no-store" },
      );
      const s = (await res.json()) as State;
      setState(s);
      setConvo(s.conversationId ?? null);
      setMessages(s.messages ?? []);
      if (c && !s.conversationId) remember(null);
    } catch {
      setError("Coach could not load. Check your connection and try again.");
    }
  }, []);

  // Open: load her state and the last chat; lock the page behind; Escape closes.
  useEffect(() => {
    if (!open) return;
    // A question from a button starts a fresh chat; otherwise the last chat comes back.
    if (autoAsk) {
      setState(null);
      setMessages([]);
    }
    void load(autoAsk ? null : recall());
    setView("chat");
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, load, onClose]);

  useEffect(() => {
    scroller.current?.scrollTo({
      top: scroller.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, status, view]);

  const patchLast = (fn: (m: Msg) => Msg) =>
    setMessages((list) => {
      const copy = [...list];
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    try {
      const room = COACH_PHOTO_MAX - photos.length;
      const next = await Promise.all([...files].slice(0, room).map(toBase64));
      setPhotos((p) => [...p, ...next]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function ask(q: string) {
    const question = q.trim();
    const sending = photos;
    if ((!question && !sending.length) || busy) return;
    setError("");
    setText("");
    setPhotos([]);
    setBusy(true);
    setStatus("Thinking");
    setMessages((list) => [
      ...list,
      { id: null, role: "user", content: question, photos: sending.map((p) => p.url) },
      { id: null, role: "assistant", content: "" },
    ]);
    try {
      const res = await fetch("/api/coach/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question,
          conversationId: convo,
          page,
          images: sending.map((p) => p.data),
        }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as {
          error?: string;
          consent?: boolean;
        };
        if (j.consent) {
          await load(convo);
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
            remember(ev.conversationId);
          } else if (ev.t === "status") setStatus(ev.text ?? "");
          else if (ev.t === "delta") {
            setStatus("");
            patchLast((m) => ({ ...m, content: m.content + (ev.text ?? "") }));
          } else if (ev.t === "done") {
            patchLast((m) => ({ ...m, id: ev.id ?? null, content: m.content.trim() }));
            setState((s) =>
              s && s.left != null ? { ...s, left: Math.max(0, s.left - 1) } : s,
            );
          } else if (ev.t === "error") throw new Error(ev.text);
        }
      }
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
      setMessages((list) =>
        list.length && !list[list.length - 1].content ? list.slice(0, -2) : list,
      );
      setText(question);
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  // Send the button's question once she can chat (after the one-time notice if needed).
  useEffect(() => {
    if (!open || !autoAsk || busy || !state || state.access !== "open" || !state.consent)
      return;
    onAutoAsked?.();
    remember(null);
    setConvo(null);
    void ask(autoAsk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoAsk, state]);

  function newChat() {
    setConvo(null);
    setMessages([]);
    setError("");
    setView("chat");
    remember(null);
    setTimeout(() => box.current?.focus(), 50);
  }

  async function openChat(id: string) {
    remember(id);
    setView("chat");
    await load(id);
  }

  if (!open || typeof document === "undefined") return null;

  const name = state?.firstName ?? "";
  const ready = state?.access === "open" && state.consent;

  const body = (() => {
    if (!state)
      return (
        <div className="flex flex-1 items-center justify-center text-sm text-muted">
          {error || "Opening Coach…"}
        </div>
      );
    if (state.access !== "open")
      return (
        <div className="m-4 rounded-[22px] bg-brand p-5 text-white">
          <p className="text-lg font-semibold">Ask Coach is part of CK Membership</p>
          <p className="mt-2 text-sm opacity-90">
            Your own coach in your pocket: answers about your workouts, food, BMI and
            women&apos;s health, based on your own progress, any time.
          </p>
          <Link
            href={memberAccessHref()}
            onClick={onClose}
            className="mt-4 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-brand"
          >
            Ask about member access
          </Link>
        </div>
      );
    if (!state.consent)
      return (
        <div className="m-4 flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
          <div className="flex items-center gap-3">
            <Avatar size="size-10" />
            <p className="text-lg font-semibold text-brand">
              Hi {name}, I&apos;m your CK Coach
            </p>
          </div>
          <p className="text-sm">
            I know every CK training and your progress, so my answers fit you. Before we
            start:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>
              Your questions, any photos you share, and the profile and progress details I
              need are sent securely to a third-party AI service to write my answers.
              Photos are not saved.
            </li>
            <li>Your CK coaches can read our chats.</li>
            <li>I give coaching advice, not medical advice.</li>
            <li>You can delete our chats and what I remember any time.</li>
          </ul>
          <button
            type="button"
            className="min-h-11 rounded-full bg-brand text-sm font-bold text-white"
            onClick={async () => {
              const r = await acceptCoachNotice();
              if (r.ok) setState((s) => (s ? { ...s, consent: true } : s));
              else setError("That did not work. Please try again.");
            }}
          >
            Let&apos;s start
          </button>
          <p className="text-xs text-muted">
            More in our{" "}
            <Link href="/privacy" onClick={onClose} className="underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      );
    if (view === "chats")
      return (
        <div className="flex flex-col gap-2 p-4">
          <button
            type="button"
            onClick={newChat}
            className="min-h-11 rounded-full bg-brand text-sm font-bold text-white"
          >
            New chat
          </button>
          {(state.chats ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void openChat(c.id)}
              className={`rounded-2xl border px-4 py-3 text-left text-sm ${c.id === convo ? "border-brand" : "border-line"} bg-surface`}
            >
              <b className="block truncate text-brand">{c.title}</b>
              <span className="text-xs text-muted">
                {new Date(c.updated_at).toLocaleDateString("en-CA", {
                  month: "short",
                  day: "numeric",
                })}
              </span>
            </button>
          ))}
          <Link
            href="/coach/memory"
            onClick={onClose}
            className="mt-2 text-center text-xs font-semibold text-brand underline"
          >
            What Coach remembers about you
          </Link>
          <Link
            href="/coach/history"
            onClick={onClose}
            className="text-center text-xs font-semibold text-brand underline"
          >
            Delete chats
          </Link>
        </div>
      );
    return (
      <div className="flex flex-col gap-3 px-4 py-4">
        {messages.length === 0 ? (
          <>
            <div className="flex gap-2">
              <Avatar />
              <div className="rounded-[20px] rounded-tl-md bg-surface px-4 py-3 text-[15px] leading-relaxed shadow-[0_1px_2px_rgba(20,21,46,0.06)]">
                Sat Sri Akal {name}! I&apos;m your CK Coach. I know your trainings and
                your progress, so ask me anything: workouts, food, your BMI, your cycle,
                pregnancy and postpartum, or send me a progress photo and I&apos;ll tell
                you what to work on.
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-10">
              {(state.starters ?? []).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void ask(s)}
                  className="rounded-full border border-brand/25 bg-surface px-3 py-2 text-left text-[13px] font-semibold text-brand"
                >
                  {s}
                </button>
              ))}
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="rounded-full border border-brand/25 bg-surface px-3 py-2 text-[13px] font-semibold text-brand"
              >
                📷 Check my progress photos
              </button>
            </div>
          </>
        ) : null}
        <ol className="flex flex-col gap-3" aria-live="polite">
          {messages.map((m, i) => {
            if (m.role === "user") {
              const note = PHOTO_NOTE.exec(m.content);
              const words = m.content.replace(PHOTO_NOTE, "").trim();
              return (
                <li key={i} className="ml-12 flex flex-col items-end gap-1">
                  {m.photos?.length ? (
                    <div className="flex gap-1">
                      {m.photos.map((u) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={u}
                          src={u}
                          alt="Photo you sent"
                          className="size-20 rounded-2xl object-cover"
                        />
                      ))}
                    </div>
                  ) : note ? (
                    <span className="rounded-full bg-surface px-3 py-1 text-xs text-muted">
                      📷 {note[1]} photo{note[1] === "1" ? "" : "s"}
                    </span>
                  ) : null}
                  {words ? (
                    <p className="rounded-[20px] rounded-br-md bg-brand px-4 py-2.5 text-[15px] text-white">
                      {words}
                    </p>
                  ) : null}
                </li>
              );
            }
            const { body: answer, replies } = splitFollowUps(m.content);
            const isLast = i === messages.length - 1;
            return (
              <li key={i} className="mr-6 flex gap-2">
                <Avatar />
                <div className="min-w-0 flex-1">
                  <div className="rounded-[20px] rounded-tl-md bg-surface px-4 py-3 shadow-[0_1px_2px_rgba(20,21,46,0.06)]">
                    {answer ? (
                      <CoachText text={answer} onLink={onClose} />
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
                    {answer && busy && isLast && status ? (
                      <p className="mt-2 text-xs text-muted">{status}…</p>
                    ) : null}
                  </div>
                  {!busy || !isLast ? (
                    <Rating
                      m={m}
                      onRated={(v) =>
                        setMessages((list) =>
                          list.map((x, j) => (j === i ? { ...x, feedback: v } : x)),
                        )
                      }
                    />
                  ) : null}
                  {isLast && !busy && replies.length ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {replies.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => void ask(r)}
                          className="rounded-full border border-brand/25 bg-surface px-3 py-1.5 text-[13px] font-semibold text-brand"
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
        {error ? (
          <p
            role="alert"
            className="rounded-2xl bg-surface p-3 text-xs font-semibold text-danger"
          >
            {error}
          </p>
        ) : null}
      </div>
    );
  })();

  return createPortal(
    <div className="coach-sheet fixed inset-0 z-[60]" data-design="v2">
      <button
        type="button"
        aria-label="Close Ask Coach"
        onClick={onClose}
        className="absolute inset-0 bg-[rgba(20,21,46,0.45)] backdrop-blur-[2px]"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Ask Coach"
        className="absolute inset-x-0 bottom-0 flex h-[90dvh] flex-col overflow-hidden rounded-t-[28px] bg-page shadow-[0_-12px_40px_rgba(20,21,46,0.25)] md:inset-x-auto md:bottom-6 md:right-6 md:h-[min(680px,85dvh)] md:w-[420px] md:rounded-[28px]"
      >
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 pb-3 pt-2">
          <div
            className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-line md:hidden"
            aria-hidden="true"
          />
          <div className="mt-2 flex min-w-0 flex-1 items-center gap-3">
            <Avatar size="size-10" />
            <div className="min-w-0">
              <p className="font-semibold text-brand">Coach</p>
              <p className="truncate text-xs text-muted">
                Your CK coach{name ? ` · here for you, ${name}` : ""}
              </p>
            </div>
          </div>
          {ready ? (
            <>
              <button
                type="button"
                aria-label="Your chats"
                onClick={() => setView(view === "chats" ? "chat" : "chats")}
                className={`mt-2 flex size-9 items-center justify-center rounded-full ${view === "chats" ? "bg-brand text-white" : "text-brand hover:bg-page"}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5 fill-none stroke-current"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  <path d="M4 6h16M4 12h16M4 18h10" strokeLinecap="round" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="New chat"
                onClick={newChat}
                className="mt-2 flex size-9 items-center justify-center rounded-full text-brand hover:bg-page"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5 fill-none stroke-current"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
              </button>
            </>
          ) : null}
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="mt-2 flex size-9 items-center justify-center rounded-full bg-page text-brand"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5 fill-none stroke-current"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div
          ref={scroller}
          className="flex flex-1 flex-col overflow-y-auto overscroll-contain"
        >
          {body}
        </div>

        {ready && view === "chat" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(text);
            }}
            className="border-t border-line bg-surface px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2"
          >
            {photos.length ? (
              <div className="mb-2 flex gap-2">
                {photos.map((p, i) => (
                  <div key={p.url} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.url}
                      alt={`Photo ${i + 1} to send`}
                      className="size-16 rounded-xl object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Remove photo ${i + 1}`}
                      onClick={() => setPhotos((list) => list.filter((x) => x !== p))}
                      className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-brand text-xs text-white"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => void addPhotos(e.target.files)}
              />
              <button
                type="button"
                aria-label="Add a photo"
                disabled={busy || photos.length >= COACH_PHOTO_MAX}
                onClick={() => fileInput.current?.click()}
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-page text-brand disabled:opacity-40"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5 fill-none stroke-current"
                  strokeWidth={1.8}
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
              </button>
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
                placeholder={photos.length ? "Add a note (optional)…" : `Message Coach…`}
                aria-label="Your message for Coach"
                className="max-h-28 min-h-11 flex-1 resize-none rounded-[22px] bg-page px-4 py-2.5 text-base"
              />
              <button
                type="submit"
                disabled={busy || (!text.trim() && !photos.length)}
                aria-label="Send"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:opacity-30"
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
            {state?.left != null && state.left <= 5 ? (
              <p className="mt-1 px-2 text-[10px] text-muted">
                {state.left} questions left today.
              </p>
            ) : null}
          </form>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}
