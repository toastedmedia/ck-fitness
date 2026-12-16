"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { guideForPage, guideWho, type Guide } from "@ck/core";
import { rateGuide, suggestGuideChange } from "@/app/admin/guides/actions";

type Ctx = { guides: Guide[]; canEdit: boolean; open: (slug: string) => void };
const GuideCtx = createContext<Ctx>({ guides: [], canEdit: false, open: () => {} });
export const useGuides = () => useContext(GuideCtx);

/** Holds the guides this person may read, and the panel they open in on any admin page. */
export function GuidesProvider({
  guides,
  canEdit,
  children,
}: {
  guides: Guide[];
  canEdit: boolean;
  children: ReactNode;
}) {
  const [slug, setSlug] = useState<string | null>(null);
  const path = usePathname();
  useEffect(() => setSlug(null), [path]);
  const guide = guides.find((g) => g.slug === slug) ?? null;
  return (
    <GuideCtx.Provider value={{ guides, canEdit, open: setSlug }}>
      {children}
      {guide ? <GuideDrawer guide={guide} onClose={() => setSlug(null)} /> : null}
    </GuideCtx.Provider>
  );
}

const QMARK =
  "M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.3a2.6 2.6 0 115 .8c-.3 1.6-2.5 1.8-2.5 3.6M12 17h.01";
function QIcon({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0 fill-none stroke-current`}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={QMARK} />
    </svg>
  );
}

/** "How this works" beside every page title: the guide for exactly this page or tab. */
export function HowButton() {
  const path = usePathname() ?? "";
  const params = useSearchParams();
  const { guides, open } = useGuides();
  const guide = guideForPage(path, Object.fromEntries(params ?? []), guides);
  if (!guide) return null;
  return (
    <button
      type="button"
      onClick={() => open(guide.slug)}
      title={guide.title}
      className="inline-flex min-h-10 items-center gap-2 rounded-[10px] bg-[#f7f0dc] px-3.5 text-sm font-semibold text-[#6a4f08] hover:bg-[#efe3c0]"
    >
      <QIcon /> How this works
    </button>
  );
}

/** The steps as a tick list, the note, and what to do next. Used in the panel and on the guide's page. */
export function GuideBody({ guide }: { guide: Guide }) {
  const { canEdit } = useGuides();
  const path = usePathname();
  const [helped, setHelped] = useState(false);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const btn =
    "inline-flex min-h-10 items-center rounded-[10px] px-4 text-sm font-semibold disabled:opacity-50";
  const ghost = `${btn} border border-[#c9ccda] bg-white text-brand hover:bg-[#f5f6fa]`;
  const suggest = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const ok = await suggestGuideChange(guide.slug, text);
      setNote(
        ok
          ? "Thank you. An owner sees it in Assistant learning."
          : "That did not save. Please try again.",
      );
      if (ok) {
        setAsking(false);
        setText("");
      }
    } catch {
      setNote("That did not save. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-5">
      <ol className="grid">
        {guide.steps.map((s, i) => (
          <li key={i} className="border-b border-[#e3e5ee] last:border-0">
            <label className="group flex cursor-pointer items-start gap-3 py-3.5 text-[15px] leading-snug">
              <input
                type="checkbox"
                className="peer mt-0.5 size-5 shrink-0 accent-[#1a1b35]"
              />
              <span className="peer-checked:text-muted peer-checked:line-through">
                <b className="sr-only">Step {i + 1}. </b>
                {s}
              </span>
            </label>
          </li>
        ))}
      </ol>
      {guide.note ? (
        <p className="rounded-[10px] bg-[#f7f0dc] px-4 py-3.5 text-[15px] leading-snug text-brand">
          <b>Good to know.</b> {guide.note}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {guide.href.startsWith("/admin/guides/") ||
        guide.href.split("?")[0] === path ? null : (
          <Link href={guide.href} className={`${btn} bg-brand text-on-brand`}>
            Take me to the page
          </Link>
        )}
        <button
          type="button"
          disabled={helped}
          className={ghost}
          onClick={() => {
            setHelped(true);
            setNote("Good to hear, thank you.");
            void rateGuide(guide.slug).catch(() => {});
          }}
        >
          This helped
        </button>
        <button type="button" className={ghost} onClick={() => setAsking((v) => !v)}>
          Suggest a change
        </button>
        {canEdit ? (
          <Link href={`/admin/guides/${guide.slug}/edit`} className={ghost}>
            Edit
          </Link>
        ) : null}
      </div>
      {asking ? (
        <div className="grid gap-2">
          <label htmlFor={`sg-${guide.slug}`} className="text-sm font-bold text-brand">
            What is missing or wrong?
          </label>
          <textarea
            id={`sg-${guide.slug}`}
            rows={4}
            maxLength={1500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-[10px] border border-[#c9ccda] px-3 py-2 text-sm"
          />
          <div>
            <button
              type="button"
              disabled={busy || !text.trim()}
              onClick={suggest}
              className={`${btn} bg-brand text-on-brand`}
            >
              {busy ? "Sending..." : "Send to the owners"}
            </button>
          </div>
        </div>
      ) : null}
      {note ? (
        <p role="status" className="text-sm font-semibold text-success">
          {note}
        </p>
      ) : null}
    </div>
  );
}

export function GuideMeta({ guide }: { guide: Guide }) {
  return (
    <p className="text-sm text-muted">
      {guide.minutes} minute{guide.minutes === 1 ? "" : "s"}. For: {guideWho(guide.who)}.
      {guide.edited && guide.updatedAt
        ? ` Changed ${new Date(guide.updatedAt).toLocaleDateString("en-CA", { timeZone: "America/Vancouver", dateStyle: "long" })}.`
        : ""}
    </p>
  );
}

function GuideDrawer({ guide, onClose }: { guide: Guide; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      from?.focus?.();
    };
  }, [onClose, guide.slug]);
  return (
    // No dark cover: the page stays usable beside the steps, so people can follow along.
    <aside
      role="dialog"
      aria-labelledby="guide-title"
      className="panel-in fixed inset-x-0 bottom-0 z-[75] max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-white px-5 pb-10 pt-6 shadow-[0_0_40px_rgba(20,27,54,0.25)] md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[420px] md:rounded-none md:px-7"
    >
      <div className="mb-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="guide-title" className="font-display text-2xl leading-tight text-brand">
            {guide.title}
          </h2>
          <div className="mt-2">
            <GuideMeta guide={guide} />
          </div>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close the guide"
          className="grid size-10 shrink-0 place-items-center rounded-full text-2xl leading-none text-brand hover:bg-[#f5f6fa]"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <GuideBody key={guide.slug} guide={guide} />
      <p className="mt-6 text-sm">
        <Link href="/admin/guides" className="font-semibold text-brand underline">
          All guides
        </Link>
      </p>
    </aside>
  );
}
