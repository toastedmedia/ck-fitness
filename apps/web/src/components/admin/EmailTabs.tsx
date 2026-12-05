import Link from "next/link";

const TABS = [
  ["overview", "Overview", "/admin/emails"],
  ["blasts", "Email blasts", "/admin/emails?tab=blasts"],
  ["series", "Follow-up series", "/admin/emails/series"],
  ["auto", "App emails", "/admin/emails?tab=auto"],
] as const;

/** One place for every email: the same tabs on each Emails page. */
export function EmailTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Email sections">
      {TABS.map(([key, label, href]) => (
        <Link
          key={key}
          href={href}
          aria-current={on === key ? "page" : undefined}
          className={`min-h-10 rounded-full border-2 px-4 py-2 text-xs font-bold ${on === key ? "border-brand bg-brand text-on-brand" : "border-line text-brand"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
