import Link from "next/link";
import { tabBar, tabCls } from "@/components/admin/ui";

export function AssistantTabs({
  on,
  waiting,
}: {
  on: "settings" | "learning";
  waiting: number;
}) {
  return (
    <nav aria-label="Assistant" className={tabBar}>
      <Link
        href="/admin/assistant"
        aria-current={on === "settings" ? "page" : undefined}
        className={tabCls(on === "settings")}
      >
        Settings
      </Link>
      <Link
        href="/admin/assistant/learning"
        aria-current={on === "learning" ? "page" : undefined}
        className={tabCls(on === "learning")}
      >
        Learning
        {waiting ? (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#b83f6f] px-1.5 text-[11px] font-bold text-white">
            {waiting}
          </span>
        ) : null}
      </Link>
    </nav>
  );
}
