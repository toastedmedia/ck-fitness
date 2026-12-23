import type { Metadata } from "next";
import { AdminAssistant } from "@/components/admin/AdminAssistant";
import { AdminNav } from "@/components/admin/AdminNav";
import { GuidesProvider } from "@/components/admin/Guides";
import { ALL_STAFF, requireStaff } from "@/lib/admin";
import { navCounts } from "@/lib/admin-counts";
import { guidesFor } from "@/lib/knowledge";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | CK Admin" },
  robots: { index: false },
};

const ALL = ["owner", "admin", "coach", "content_manager", "support"];
/** Seven places. Every page lives inside one, so the menu stays short as features grow. The knowledge
 *  base is a fixed button at the foot of the menu, not an eighth place. */
type Place = "today" | "people" | "coach" | "content" | "messages" | "money" | "settings";
const PLACES: { key: Place; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "people", label: "People" },
  { key: "coach", label: "Ask Coach" },
  { key: "content", label: "Content" },
  { key: "messages", label: "Messages" },
  { key: "money", label: "Money" },
  { key: "settings", label: "Settings" },
];
const OPS_ROLES = ["owner", "admin"];
const PEOPLE_ROLES = ["owner", "admin", "coach"];
const NAV: { place: Place; href: string; label: string; roles: string[] }[] = [
  { place: "today", href: "/admin", label: "Today", roles: ALL },
  { place: "today", href: "/admin/reports", label: "Daily report", roles: PEOPLE_ROLES },
  {
    place: "people",
    href: "/admin/users",
    label: "Members",
    roles: ["owner", "admin", "support", "coach"],
  },
  { place: "people", href: "/admin/leads", label: "Leads", roles: PEOPLE_ROLES },
  { place: "people", href: "/admin/calendar", label: "Calendar", roles: PEOPLE_ROLES },
  {
    place: "people",
    href: "/admin/accountability",
    label: "Call list",
    roles: PEOPLE_ROLES,
  },
  {
    place: "people",
    href: "/admin/support",
    label: "Support inbox",
    roles: ["owner", "admin", "support", "coach"],
  },
  {
    place: "people",
    href: "/admin/community",
    label: "Community",
    roles: ["owner", "admin", "support", "coach"],
  },
  { place: "coach", href: "/admin/coach", label: "Ask Coach", roles: PEOPLE_ROLES },
  {
    place: "content",
    href: "/admin/programs",
    label: "Trainings",
    roles: ["owner", "admin", "content_manager", "coach"],
  },
  {
    place: "content",
    href: "/admin/videos",
    label: "Videos",
    roles: ["owner", "admin", "content_manager"],
  },
  {
    place: "content",
    href: "/admin/meal-plans",
    label: "Meal plans",
    roles: ["owner", "admin", "coach", "content_manager"],
  },
  {
    place: "content",
    href: "/admin/banners",
    label: "Home banners",
    roles: ["owner", "admin", "content_manager"],
  },
  {
    place: "content",
    href: "/admin/tags",
    label: "Training tags",
    roles: ["owner", "admin", "content_manager"],
  },
  { place: "messages", href: "/admin/whatsapp", label: "WhatsApp", roles: PEOPLE_ROLES },
  { place: "messages", href: "/admin/emails", label: "Email", roles: OPS_ROLES },
  {
    place: "messages",
    href: "/admin/notifications",
    label: "Push notifications",
    roles: OPS_ROLES,
  },
  {
    place: "messages",
    href: "/admin/push-automations",
    label: "Automatic pushes",
    roles: OPS_ROLES,
  },
  { place: "messages", href: "/admin/sms", label: "Text messages", roles: OPS_ROLES },
  { place: "money", href: "/admin/billing", label: "Payments", roles: OPS_ROLES },
  { place: "money", href: "/admin/kpis", label: "KPIs", roles: OPS_ROLES },
  { place: "settings", href: "/admin/settings", label: "Settings", roles: OPS_ROLES },
  { place: "settings", href: "/admin/assistant", label: "Assistant", roles: OPS_ROLES },
  {
    place: "settings",
    href: "/admin/nutrition-lab",
    label: "Calorie test",
    roles: OPS_ROLES,
  },
  { place: "settings", href: "/admin/android", label: "Android test app", roles: ALL },
  { place: "settings", href: "/admin/crm", label: "CRM sync", roles: OPS_ROLES },
  { place: "settings", href: "/admin/health", label: "Site health", roles: OPS_ROLES },
  { place: "settings", href: "/admin/audit", label: "Audit log", roles: OPS_ROLES },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { roles, db } = await requireStaff(ALL_STAFF);
  const ops = roles.some((r) => OPS_ROLES.includes(r));
  const [guides, counts] = await Promise.all([guidesFor(roles), navCounts(db, ops)]);
  const visible = NAV.filter((n) => n.roles.some((r) => roles.includes(r as never)));
  const places = PLACES.map((p) => ({
    key: p.key,
    label: p.label,
    items: visible
      .filter((n) => n.place === p.key)
      .map(({ href, label }) => ({ href, label, n: counts[href] })),
  })).filter((p) => p.items.length);
  return (
    <GuidesProvider guides={guides} canEdit={ops}>
      <div className="admin-c min-h-dvh bg-white md:pl-[250px]">
        <AdminNav places={places} />
        <main
          id="main"
          className="mx-auto flex max-w-[1320px] flex-col gap-4 px-4 pb-40 pt-5 md:px-9 md:pb-28 md:pt-8"
        >
          {children}
        </main>
        <AdminAssistant full={ops} />
      </div>
    </GuidesProvider>
  );
}
