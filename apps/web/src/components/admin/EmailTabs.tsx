import Link from "next/link";
import { tabBar, tabCls } from "@/components/admin/ui";

const TABS = [
  ["overview", "Overview", "/admin/emails"],
  ["blasts", "Email blasts", "/admin/emails?tab=blasts"],
  ["series", "Follow-up series", "/admin/emails/series"],
  ["auto", "App emails", "/admin/emails?tab=auto"],
] as const;

/** One place for every email: the same tabs on each Emails page. */
export function EmailTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav className={tabBar} aria-label="Email sections">
      {TABS.map(([key, label, href]) => (
        <Link
          key={key}
          href={href}
          aria-current={on === key ? "page" : undefined}
          className={tabCls(on === key)}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
