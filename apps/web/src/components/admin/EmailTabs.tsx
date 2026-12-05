import Link from "next/link";
import { H1, tabBar, tabCls } from "@/components/admin/ui";

const TABS = [
  ["dashboard", "Dashboard", "/admin/emails"],
  ["campaigns", "Campaigns", "/admin/emails/campaigns"],
  ["automations", "Automations", "/admin/emails/series"],
  ["subscribers", "Subscribers", "/admin/emails/subscribers"],
  ["templates", "Templates", "/admin/emails/templates"],
  ["reports", "Reports", "/admin/emails/reports"],
] as const;
export type EmailTab = (typeof TABS)[number][0];

/** The top of every Email page: title, Create campaign, and the six Email tabs. */
export function EmailHeader({ on }: { on: EmailTab }) {
  return (
    <>
      <H1
        sub="Send one-off emails, run automatic email journeys, and see who opened what."
        right={
          <Link
            href="/admin/emails/new"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent shadow-sm hover:brightness-105"
          >
            <span aria-hidden="true">+</span> Create campaign
          </Link>
        }
      >
        Email
      </H1>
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
    </>
  );
}
