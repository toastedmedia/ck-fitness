"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A panel that slides in from the right over a list (People -> Members). The address keeps ?p=<id>,
 * so a form inside can return to it; closing goes back to the list exactly as it was.
 */
export function SidePanel({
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
      className="fixed inset-0 z-[70] flex justify-end bg-[rgba(20,27,54,0.35)]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="panel-title"
        className="panel-in relative h-full w-full max-w-xl overflow-y-auto bg-white shadow-2xl"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-page text-lg font-bold text-brand hover:bg-line"
        >
          <span aria-hidden="true">×</span>
        </button>
        <div className="grid gap-5 px-5 pb-10 pt-6 sm:px-7">{children}</div>
      </div>
    </div>
  );
}
