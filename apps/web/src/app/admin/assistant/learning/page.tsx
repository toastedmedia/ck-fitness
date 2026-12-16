import type { Metadata } from "next";
import Link from "next/link";
import { helpfulScore } from "@ck/core";
import { ABtn, Flash, H1, Panel, Tile, aInput, btnCls } from "@/components/admin/ui";
import { SubmitBtn } from "@/components/admin/SubmitBtn";
import { OPS, requireStaff } from "@/lib/admin";
import { loadLearned, loadReviews, loadWaiting } from "@/lib/assistant/learning";
import { loadStyle } from "@/lib/assistant/inbox";
import { loadNotes } from "@/lib/assistant/notes";
import { loadGuides } from "@/lib/knowledge";
import { AssistantTabs } from "../Tabs";
import { answerQuestion, approveCorrection, dismissFeedback, reviewNow } from "./actions";

export const metadata: Metadata = { title: "Assistant learning" };
export const maxDuration = 90;

const SAVED: Record<string, string> = {
  learned: "Approved. The Assistant follows it from now on.",
  dismissed: "Removed from the list.",
  review: "It looked back at the last 7 days.",
};
const day = (d: string) =>
  new Date(d).toLocaleDateString("en-CA", {
    timeZone: "America/Vancouver",
    month: "short",
    day: "numeric",
  });

export default async function LearningPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; g?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const count = (kind: string) =>
    db
      .from("assistant_feedback")
      .select("id", { count: "exact", head: true })
      .eq("kind", kind)
      .gte("created_at", since);
  const [waiting, learned, reviews, notes, style, guides, good, bad] = await Promise.all([
    loadWaiting(db),
    loadLearned(db),
    loadReviews(db),
    loadNotes(db),
    loadStyle(db),
    loadGuides(),
    count("helpful"),
    count("wrong"),
  ]);
  const fixes = waiting.filter((w) => w.kind === "wrong");
  const changes = waiting.filter((w) => w.kind === "guide_change");
  const questions = waiting
    .filter((w) => w.kind === "question")
    .sort((a, b) => b.times - a.times);
  const rated = (good.count ?? 0) + (bad.count ?? 0);
  const score = helpfulScore(good.count ?? 0, bad.count ?? 0);
  const last = reviews[0];
  const made = sp.g ? guides.find((g) => g.slug === sp.g) : null;
  const toCheck = fixes.length + changes.length;

  return (
    <>
      <H1 sub="It gets better from what your team tells it. Nothing becomes a rule or a guide until you approve it.">
        Assistant
      </H1>
      <AssistantTabs on="learning" waiting={waiting.length} />
      {sp.saved === "guide" && made ? (
        <Flash>
          Saved as a guide:{" "}
          <Link href={`/admin/guides/${made.slug}`} className="underline">
            {made.title}
          </Link>
          . The Assistant knows it now.
        </Flash>
      ) : sp.saved && SAVED[sp.saved] ? (
        <Flash>{SAVED[sp.saved]}</Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          {sp.error === "empty"
            ? "Write the answer first."
            : "That did not save. Please try again."}
        </Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Helpful answers"
          value={score == null ? "No ratings" : `${score}%`}
          note={
            rated
              ? `of ${rated} rated, last 30 days`
              : "tap Helpful or Not right in a chat"
          }
        />
        <Tile
          label="Waiting for you"
          value={waiting.length}
          note={`${toCheck} to check, ${questions.length} without an answer`}
        />
        <Tile
          label="Corrections it follows"
          value={learned.length}
          note={`plus ${notes.length} note${notes.length === 1 ? "" : "s"}`}
        />
        <Tile
          label="Guides it knows"
          value={guides.length}
          note={`${guides.filter((g) => g.edited).length} written or changed by you`}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="grid min-w-0 gap-4">
          {toCheck ? (
            <Panel hot title={`Check these first (${toCheck})`}>
              <ul>
                {fixes.map((f) => (
                  <li
                    key={f.id}
                    className="border-t border-[#e3e5ee] py-4 first:border-t-0 first:pt-0"
                  >
                    <p className="text-[15px] font-bold text-brand">
                      &ldquo;{f.question || "(no question kept)"}&rdquo;
                    </p>
                    <details className="mt-1 text-sm">
                      <summary className="cursor-pointer font-semibold text-muted">
                        What it answered, {day(f.created_at)}
                      </summary>
                      <p className="mt-1 whitespace-pre-wrap rounded-[10px] bg-[#f5f6fa] p-3">
                        {f.answer}
                      </p>
                    </details>
                    <form
                      action={approveCorrection.bind(null, f.id)}
                      className="mt-2 grid gap-2"
                    >
                      <label className="grid gap-1 text-sm font-bold text-brand">
                        What it should say from now on
                        <textarea
                          name="note"
                          rows={3}
                          maxLength={600}
                          defaultValue={f.note}
                          className={`${aInput} py-2`}
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <ABtn variant="primary">Approve</ABtn>
                        <ABtn formAction={dismissFeedback.bind(null, f.id)}>Dismiss</ABtn>
                      </div>
                    </form>
                  </li>
                ))}
                {changes.map((c) => (
                  <li
                    key={c.id}
                    className="border-t border-[#e3e5ee] py-4 first:border-t-0 first:pt-0"
                  >
                    <p className="text-[15px] font-bold text-brand">
                      Change asked for: {c.question}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[15px]">{c.note}</p>
                    <form
                      action={dismissFeedback.bind(null, c.id)}
                      className="mt-2 flex flex-wrap gap-2"
                    >
                      <Link
                        href={`/admin/guides/${c.guide}/edit?from=${c.id}`}
                        className={btnCls("primary")}
                      >
                        Edit the guide
                      </Link>
                      <ABtn>Dismiss</ABtn>
                    </form>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel title={`Questions without an answer (${questions.length})`}>
            {questions.length ? (
              <ul>
                {questions.map((x) => (
                  <li
                    key={x.id}
                    className="border-t border-[#e3e5ee] py-4 first:border-t-0 first:pt-0"
                  >
                    <p className="text-[15px] font-bold text-brand">{x.question}</p>
                    <p className="text-[13px] text-muted">
                      Asked {x.times} time{x.times === 1 ? "" : "s"}, last{" "}
                      {day(x.updated_at)}
                    </p>
                    <form
                      action={answerQuestion.bind(null, x.id)}
                      className="mt-2 grid gap-2"
                    >
                      {x.suggestion ? (
                        <p className="rounded-[10px] bg-[#f7f0dc] px-3 py-2 text-sm">
                          The Assistant drafted this from the project&apos;s documents.
                          Check every step before you save it.
                        </p>
                      ) : null}
                      <label className="grid gap-1 text-sm font-bold text-brand">
                        Title of the guide
                        <input
                          name="title"
                          maxLength={140}
                          defaultValue={x.suggestion?.title ?? x.question}
                          className={aInput}
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-bold text-brand">
                        Steps, one on each line
                        <textarea
                          name="steps"
                          rows={x.suggestion ? x.suggestion.steps.length + 1 : 3}
                          defaultValue={x.suggestion?.steps.join("\n")}
                          className={`${aInput} py-2`}
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <ABtn variant="primary">Make it a guide</ABtn>
                        <ABtn formAction={dismissFeedback.bind(null, x.id)}>
                          Not needed
                        </ABtn>
                      </div>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[15px] text-muted">
                None right now. When the Assistant does not know something, it says so and
                the question lands here.
              </p>
            )}
          </Panel>

          {learned.length ? (
            <Panel title="Corrections it follows">
              <ul>
                {learned.map((l) => (
                  <li
                    key={l.id}
                    className="flex items-start justify-between gap-4 border-t border-[#e3e5ee] py-3 first:border-t-0 first:pt-0"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] text-muted">&ldquo;{l.question}&rdquo;</p>
                      <p className="text-[15px]">{l.note}</p>
                    </div>
                    <form action={dismissFeedback.bind(null, l.id)}>
                      <ABtn>Forget</ABtn>
                    </form>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[13px] text-muted">
                Used in answers to owners and admins. To change what the rest of the team
                reads, edit the guide.
              </p>
            </Panel>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-4">
          <Panel title="Its look back, every Monday">
            {last ? (
              <>
                <p className="text-[15px]">{last.summary || "Nothing to report yet."}</p>
                {last.suggested ? (
                  <p className="mt-2 text-sm font-semibold text-brand">
                    It drafted {last.suggested} guide{last.suggested === 1 ? "" : "s"} for
                    you to check.
                  </p>
                ) : null}
                <ul className="mt-3 text-sm">
                  {reviews.map((r) => {
                    const s = helpfulScore(r.helpful, r.wrong);
                    return (
                      <li
                        key={r.week}
                        className="grid grid-cols-[5rem_1fr_auto] items-center gap-3 border-t border-[#e3e5ee] py-2"
                      >
                        <span className="text-muted">{day(`${r.week}T12:00:00Z`)}</span>
                        <span className="h-2.5 overflow-hidden rounded-full bg-[#eceef5]">
                          <span
                            className="block h-full rounded-full bg-[#5b4bd6]"
                            style={{ width: `${s ?? 0}%` }}
                          />
                        </span>
                        <b className="tabular-nums">
                          {s == null ? "No ratings" : `${s}%`}
                        </b>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className="text-[15px] text-muted">
                The first one comes next Monday: how its answers were rated, what it got
                wrong, and guides it suggests for questions it could not answer.
              </p>
            )}
            <form action={reviewNow} className="mt-3">
              <SubmitBtn busy="Looking back, about 20 seconds...">
                Look back at the last 7 days now
              </SubmitBtn>
            </form>
          </Panel>
          <Panel title="How to teach it">
            <ul className="grid gap-3 text-[15px]">
              <li>
                <b>Change its drafts.</b> It keeps your last 8 changes ({style.length}{" "}
                now) and writes the next ones your way.{" "}
                <Link href="/admin/assistant#style" className="underline">
                  See them
                </Link>
              </li>
              <li>
                <b>Say &ldquo;Remember&rdquo;.</b> For example: remember we are closed on
                December 25.{" "}
                <Link href="/admin/assistant#notes" className="underline">
                  {notes.length} note{notes.length === 1 ? "" : "s"}
                </Link>
              </li>
              <li>
                <b>Press Not right</b> under a wrong answer and write what it should have
                said. It lands here for you to approve.
              </li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
