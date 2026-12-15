"use client";

import { useActionState, useState } from "react";
import { sendHelpRequest, type HelpState } from "@/app/(app)/accountability/help/actions";

const TOPICS = [
  ["help", "General help"],
  ["coaching", "Coaching with CK"],
  ["billing", "Membership"],
  ["other", "Something else"],
] as const;

const initial: HelpState = { status: "idle" };

/**
 * The "Talk to a real person" form. While it sends, the button is greyed out and a full-card
 * "Sending your request" screen shows, so a second tap cannot send it twice. After it is sent the
 * member sees a clear confirmation, and the request appears in "Your requests" below.
 */
export function HelpRequestForm({
  defaultCategory,
  defaultMessage,
  program,
}: {
  defaultCategory: string;
  defaultMessage: string;
  program: string;
}) {
  const [state, action, pending] = useActionState(sendHelpRequest, initial);
  const [category, setCategory] = useState(defaultCategory);
  const [message, setMessage] = useState(defaultMessage);
  // Each send gives a new state object; "Ask something else" hides the confirmation for that one.
  const [dismissed, setDismissed] = useState<HelpState | null>(null);
  const confirmed = state.status === "sent" && dismissed !== state;

  return (
    <div className="relative">
      {confirmed ? (
        <div
          role="status"
          className="flex flex-col items-center gap-3 rounded-card bg-success-soft p-5 text-center"
        >
          <span
            aria-hidden
            className="flex h-12 w-12 items-center justify-center rounded-full bg-success text-xl text-white"
          >
            ✓
          </span>
          <p className="text-base font-bold text-success">Your request has been sent</p>
          <p className="text-sm text-success">
            Thank you. Someone from CK will reply right here in the app. You can follow it
            under Your requests below.
          </p>
          <button
            type="button"
            onClick={() => {
              setMessage("");
              setCategory("help");
              setDismissed(state);
            }}
            className="min-h-11 rounded-button border-2 border-success px-4 text-sm font-bold text-success"
          >
            Ask something else
          </button>
        </div>
      ) : (
        <form action={action} className="flex flex-col gap-3" aria-busy={pending}>
          <input type="hidden" name="program" value={program} />
          {state.status === "error" ? (
            <p
              role="alert"
              className="rounded-card bg-surface p-3 text-sm font-semibold text-danger"
            >
              {state.reason === "message"
                ? "Please write a short message."
                : "We could not send that. Please try again."}
            </p>
          ) : null}
          {state.status === "repeat" ? (
            <p
              role="status"
              className="rounded-card bg-page p-3 text-sm font-semibold text-brand"
            >
              We already have this message and it is still open. We will reply here, so
              there is no need to send it again.
            </p>
          ) : null}
          {state.status === "limit" ? (
            <p
              role="status"
              className="rounded-card bg-page p-3 text-sm font-semibold text-brand"
            >
              You have sent several requests today. We have them all and will reply soon.
              If it is urgent, use WhatsApp above.
            </p>
          ) : null}
          <label className="help-label">
            What is this about?
            <select
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={pending}
              className="help-field mt-1 min-h-11 w-full rounded-2xl border-2 border-line bg-surface px-3 font-normal"
            >
              {TOPICS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="help-label">
            Your message
            <textarea
              name="message"
              rows={5}
              maxLength={2000}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={pending}
              className="help-field mt-1 w-full rounded-2xl border-2 border-line bg-surface p-3 font-normal"
            />
          </label>
          <p className="text-xs text-muted">
            Please do not include medical details. For urgent health concerns, contact a
            health professional.
          </p>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-button bg-brand px-4 text-base font-bold text-on-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
          >
            {pending ? (
              <>
                <span
                  aria-hidden
                  className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                />
                Sending…
              </>
            ) : (
              "Send message"
            )}
          </button>
        </form>
      )}
      {pending ? (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-card bg-surface/90 text-center"
        >
          <span
            aria-hidden
            className="h-9 w-9 animate-spin rounded-full border-4 border-line border-t-brand"
          />
          <p className="text-base font-bold text-brand">Sending your request…</p>
          <p className="text-sm text-muted">Please wait, this takes a moment.</p>
        </div>
      ) : null}
    </div>
  );
}
