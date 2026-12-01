import Link from "next/link";
import { AccountMenu } from "@/components/app/AccountMenu";

/** New design: a small header (avatar menu, date, "Hi, Name", bell) so the score sits high on screen. */
export function HomeHeaderV2({
  date,
  name,
  line,
  unread,
  initial,
}: {
  date: string;
  name: string;
  line: string;
  unread: number;
  initial: string;
}) {
  return (
    <header className="flex items-center gap-3">
      <AccountMenu initial={initial} align="left" />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] text-muted">{date}</p>
        <h1 className="truncate text-[20px] leading-tight text-brand">Hi, {name}</h1>
        <p className="sr-only">{line}</p>
      </div>
      <Link
        href="/notifications"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative grid size-11 shrink-0 place-items-center rounded-full bg-surface text-brand"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-current"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5a2 2 0 0 0 4 0" />
        </svg>
        {unread ? (
          <span className="absolute right-[11px] top-[10px] size-2 rounded-full bg-danger" />
        ) : null}
      </Link>
    </header>
  );
}
