"use client";
import { usePathname } from "next/navigation";

/** Which of the 7 admin places a page belongs to, by its address (shown above every page title). */
const PREFIXES: [string, string][] = [
  ["/admin/users", "People"],
  ["/admin/leads", "People"],
  ["/admin/calendar", "People"],
  ["/admin/accountability", "People"],
  ["/admin/support", "People"],
  ["/admin/community", "People"],
  ["/admin/coach", "Ask Coach"],
  ["/admin/programs", "Content"],
  ["/admin/videos", "Content"],
  ["/admin/meal-plans", "Content"],
  ["/admin/banners", "Content"],
  ["/admin/tags", "Content"],
  ["/admin/emails", "Messages"],
  ["/admin/notifications", "Messages"],
  ["/admin/push-automations", "Messages"],
  ["/admin/sms", "Messages"],
  ["/admin/whatsapp", "Messages"],
  ["/admin/billing", "Money"],
  ["/admin/kpis", "Money"],
  ["/admin/settings", "Settings"],
  ["/admin/assistant", "Settings"],
  ["/admin/nutrition-lab", "Settings"],
  ["/admin/android", "Settings"],
  ["/admin/crm", "Settings"],
  ["/admin/audit", "Settings"],
  ["/admin/health", "Settings"],
];

export function placeFor(path: string): string {
  return PREFIXES.find(([p]) => path === p || path.startsWith(`${p}/`))?.[1] ?? "Today";
}

export function PlaceEyebrow() {
  const path = usePathname() ?? "";
  return (
    <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
      {placeFor(path)}
    </p>
  );
}
