"use client";
import { useEffect, useRef, useState } from "react";

type ActionFn = (formData: FormData) => void | Promise<void>;

/**
 * Wraps the Users table in a form with a toolbar. Tick people (or the select-all box in the header) and
 * the toolbar appears with the actions. The table itself is drawn by the server.
 */
export function UsersBulk({
  back,
  tags,
  programs,
  tagAction,
  untagAction,
  accessAction,
  deleteAction,
  children,
}: {
  back: string;
  tags: { id: string; name: string }[];
  programs: { id: string; title: string }[];
  tagAction: ActionFn;
  untagAction: ActionFn;
  accessAction: ActionFn;
  deleteAction: ActionFn;
  children: React.ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const f = form.current;
    if (!f) return;
    const boxes = () =>
      Array.from(f.querySelectorAll<HTMLInputElement>('input[name="ids"]'));
    const refresh = () => {
      const all = boxes();
      const n = all.filter((b) => b.checked).length;
      setCount(n);
      const head = f.querySelector<HTMLInputElement>("[data-select-all]");
      if (head) {
        head.checked = n > 0 && n === all.length;
        head.indeterminate = n > 0 && n < all.length;
      }
    };
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.matches("[data-select-all]")) boxes().forEach((b) => (b.checked = t.checked));
      refresh();
    };
    f.addEventListener("change", onChange);
    return () => f.removeEventListener("change", onChange);
  }, []);

  const btn =
    "min-h-10 rounded-[10px] border border-[#c9ccda] bg-surface px-3 text-sm font-semibold text-brand hover:bg-page";
  const field =
    "min-h-10 rounded-[10px] border border-[#c9ccda] bg-surface px-2 text-sm font-normal";
  return (
    <form ref={form} className="flex flex-col gap-3">
      <input type="hidden" name="back" value={back} />
      <div
        className={`sticky top-2 z-10 flex flex-col gap-2 rounded-card border border-line bg-surface p-3 shadow-sm ${count === 0 ? "hidden" : ""}`}
        role="region"
        aria-label="Actions for selected members"
      >
        <p className="text-sm font-bold text-brand" role="status" aria-live="polite">
          {count} selected
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select name="tag_id" className={field} aria-label="Existing tag">
            <option value="">Choose a tag</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input
            name="new_tag"
            maxLength={30}
            placeholder="or type a new tag"
            className={field}
            aria-label="New tag name"
          />
          <button formAction={tagAction} className={btn}>
            Add tag
          </button>
          <button formAction={untagAction} className={btn}>
            Remove tag
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select name="program_id" className={field} aria-label="Training to give">
            <option value="">Give a training…</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <select name="scope" className={field} aria-label="What to give">
            <option value="training">This training only</option>
            <option value="membership">CK Membership (all member trainings)</option>
          </select>
          <button formAction={accessAction} className={btn}>
            Give access (up to 100)
          </button>
          <button formAction="/admin/users/export" formMethod="post" className={btn}>
            Download selected (CSV)
          </button>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-bold text-danger">
            Delete the selected accounts
          </summary>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              name="delete_confirm"
              placeholder="Type DELETE"
              autoComplete="off"
              className={`${field} max-w-[10rem]`}
              aria-label="Type DELETE to confirm"
            />
            <button
              formAction={deleteAction}
              className="min-h-10 rounded-[10px] border-2 border-danger bg-surface px-3 text-sm font-semibold text-danger"
            >
              Delete {count} account{count === 1 ? "" : "s"} for good (up to 100)
            </button>
          </div>
          <p className="mt-1 text-xs text-muted">
            Deletes the app account and everything in it (check-ins, progress, photos),
            and cancels any Stripe subscription. It cannot be undone. Staff accounts, your
            own account and the App Review login are always skipped. Leads in Admin -&gt;
            Leads are not touched.
          </p>
        </details>
      </div>
      {children}
    </form>
  );
}
