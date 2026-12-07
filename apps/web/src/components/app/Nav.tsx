"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/home", label: "Home", icon: "M3 11l9-8 9 8M5 10v10h14V10" },
  {
    href: "/programs",
    label: "Trainings",
    icon: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5",
  },
  { href: "/progress", label: "Progress", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  {
    href: "/accountability",
    label: "Accountability",
    icon: "M12 3a9 9 0 100 18 9 9 0 000-18zM8 12.5l3 3 5-6",
  },
  {
    href: "/community",
    label: "Community",
    icon: "M9 4a3 3 0 100 6 3 3 0 000-6zM3 20c.5-3.5 3-5 6-5s5.5 1.5 6 5M17 6a2.4 2.4 0 110 4.8M16 14.2c2.6 0 4.5 1.3 5 4.3",
  },
] as const;

/** Tabs shown in every nav (Community only while its switch is on). */
export const navItems = (community: boolean) =>
  ITEMS.filter((i) => community || i.href !== "/community");

/** Bottom bar on phones, left sidebar on larger screens. Same items either way (Community only when on). */
export function Nav({
  hideOnPhone = false,
  community = false,
}: {
  hideOnPhone?: boolean;
  /** The Community switch (Admin -> Settings), read on the server by the layout. */
  community?: boolean;
}) {
  const path = usePathname();
  const SHOWN = navItems(community);
  return (
    <nav
      aria-label="Main"
      className={`${hideOnPhone ? "max-md:hidden " : ""}fixed inset-x-0 bottom-0 z-40 grid ${SHOWN.length === 5 ? "grid-cols-5" : "grid-cols-4"} border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:left-0 md:right-auto md:w-56 md:grid-cols-1 md:content-start md:gap-1 md:border-r md:border-t-0 md:p-4`}
    >
      <p className="hidden px-3 pb-4 pt-2 font-display text-xl text-brand md:block">
        Chardikala Fitness
      </p>
      {SHOWN.map((item) => {
        const on = path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium md:min-h-12 md:flex-row md:justify-start md:gap-3 md:rounded-card md:px-3 md:text-sm ${
              on ? "font-bold text-brand md:bg-page" : "text-muted"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5 fill-none stroke-current"
              strokeWidth={on ? 2.2 : 1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={item.icon} />
            </svg>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
