"use client";

import { useState, useTransition } from "react";
import { aInput } from "@/components/admin/ui";
import { draftWaReply, replyWa } from "./actions";

/** The reply box: type, or let the assistant write a reply to edit. Nothing goes out until Send. */
export function ReplyBox({ thread, open }: { thread: string; open: boolean }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [sending, setSending] = useState(false);

  const suggest = () =>
    start(async () => {
      setNote(null);
      const r = await draftWaReply(thread);
      if (r.ok && r.text) {
        setText(r.text);
        setDraft(r.text);
      } else setNote(r.error ?? "No reply written.");
    });

  return (
    <form action={replyWa} onSubmit={() => setSending(true)} className="space-y-2">
      <input type="hidden" name="thread" value={thread} />
      <input type="hidden" name="draft" value={draft} />
      <label className="block">
        <span className="sr-only">Your reply</span>
        <textarea
          name="body"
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
      {note ? <p className="text-xs text-danger">{note}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!open || !text.trim() || sending}
          className="inline-flex min-h-10 items-center rounded-xl bg-[#1f9d55] px-4 text-xs font-bold text-white shadow-sm disabled:opacity-50"
        >
          {sending ? "Sending…" : "Send on WhatsApp"}
        </button>
        <button
          type="button"
          onClick={suggest}
          disabled={busy || !open}
          className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand disabled:opacity-50"
        >
          {busy ? "Writing…" : "✨ Write a reply for me"}
        </button>
      </div>
    </form>
  );
}
