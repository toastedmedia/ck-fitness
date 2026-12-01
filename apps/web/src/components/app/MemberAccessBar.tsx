import Link from "next/link";

/** The help form, opened with the topic and a ready-written message about member access. */
export const memberAccessHref = (program?: string) =>
  `/accountability/help?ask=member${program ? `&program=${encodeURIComponent(program)}` : ""}`;

/**
 * Floating bar above the tab bar on the Trainings page for people on a free account.
 * Kept deliberately plain: no price, no "buy" or "join", no outside links (App Store rules).
 * It only sends them to a message form inside the app.
 */
export function MemberAccessBar() {
  return (
    <>
      <div className="h-16" aria-hidden="true" />
      <aside
        aria-label="Member access"
        className="member-access-bar fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl items-center gap-3 rounded-card bg-brand px-4 py-3 text-on-brand shadow-lg md:bottom-4 md:left-60"
      >
        <p className="min-w-0 flex-1 text-xs">
          <b className="block text-[13px]">Want the member trainings?</b>
          Send our team a message.
        </p>
        <Link
          href={memberAccessHref()}
          className="inline-flex min-h-11 shrink-0 items-center rounded-button bg-accent px-4 text-xs font-bold text-on-accent"
        >
          Message us
        </Link>
      </aside>
    </>
  );
}
