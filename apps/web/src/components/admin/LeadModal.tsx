"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Popup over the Leads board for one lead. The address keeps ?lead=<id>, so saving any form inside
 * keeps it open; closing returns to the board exactly as it was (filters kept, no page change).
 */
export function LeadModal({
  closeHref,
  children,
}: {
  closeHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = () => router.push(closeHref, { scroll: false });

  useEffect(() => {
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(closeHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [closeHref, router]);

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-title"
        className="panel-in relative h-full w-full max-w-5xl overflow-y-auto bg-[#f7f8fb] shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex justify-end bg-[#f7f8fb]/95 px-4 pt-3 backdrop-blur">
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            className="inline-flex min-h-10 items-center gap-1 rounded-[10px] border border-[#c9ccda] bg-surface px-4 text-sm font-semibold text-brand"
          >
            Close <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="grid gap-4 px-4 pb-10 sm:px-6">{children}</div>
      </div>
    </div>
  );
}
