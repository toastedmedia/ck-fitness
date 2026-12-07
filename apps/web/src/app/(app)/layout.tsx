import { redirect } from "next/navigation";
import { AppNudges } from "@/components/app/AppNudges";
import { AskCoachBar } from "@/components/coach/AskCoachBar";
import { HealthSync } from "@/components/app/HealthSync";
import { NativePush } from "@/components/app/NativePush";
import { Nav } from "@/components/app/Nav";
import { PillNav } from "@/components/app/PillNav";
import { SwipeNav } from "@/components/app/SwipeNav";
import { ScrollTop } from "@/components/app/ScrollTop";
import { TopActions } from "@/components/app/TopActions";
import { recordNativeApp } from "@/lib/native-seen";
import { getContext } from "@/lib/app";
import { getDesign } from "@/lib/design";
import { track } from "@/lib/events";
import { notificationFilter } from "@/lib/notifications-filter";
import { loadAppStatus } from "@/lib/app-status";
import { coachGate } from "@/lib/coach/access";
import { isNativeApp } from "@/lib/native";
import { loadPushSettings } from "@/lib/push-settings";
import { getSwitches } from "@/lib/switches";

export const dynamic = "force-dynamic";

/** Frame for every signed-in page: login and onboarding checks, navigation, last-seen tracking. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile } = await getContext();
  if (!profile?.onboarding_complete) redirect("/onboarding");

  // Record that she opened the app (at most once an hour) so inactivity can be spotted fairly.
  const last = profile.last_active_at ? new Date(profile.last_active_at).getTime() : 0;
  if (Date.now() - last > 3_600_000) {
    await supabase
      .from("profiles")
      .update({ last_active_at: new Date().toISOString() })
      .eq("user_id", user.id);
    await track(user.id, "dashboard_viewed");
  }
  await recordNativeApp(user.id);

  let unreadQuery = supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("read_at", null);
  const visibleNotifications = await notificationFilter();
  const { community } = await getSwitches();
  if (visibleNotifications) unreadQuery = unreadQuery.or(visibleNotifications);
  const native = await isNativeApp();
  const [{ count: unread }, { v2 }, pushSettings, appStatus, coach] = await Promise.all([
    unreadQuery,
    getDesign(),
    native ? loadPushSettings() : null,
    native ? loadAppStatus(user.id) : null,
    coachGate(),
  ]);
  const showCoach = coach.access !== "hidden";

  return (
    <div
      data-design={v2 ? "v2" : undefined}
      className={`min-h-dvh md:pb-8 md:pl-56 ${showCoach ? "pb-40" : "pb-24"}`}
    >
      {/* New design: floating pill on phones, the usual sidebar on larger screens. */}
      <Nav hideOnPhone={v2} community={community} />
      {v2 ? <PillNav community={community} /> : null}
      {v2 ? <SwipeNav community={community} /> : null}
      <ScrollTop />
      {showCoach ? <AskCoachBar locked={coach.access === "locked"} /> : null}
      <NativePush />
      <HealthSync />
      {pushSettings ? (
        <AppNudges
          reaskDays={pushSettings.reaskDays}
          reaskMax={pushSettings.reaskMax}
          status={appStatus}
        />
      ) : null}
      <main
        id="main"
        className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-6 md:max-w-2xl md:pt-10"
      >
        <TopActions
          initial={(profile.first_name?.[0] ?? "?").toUpperCase()}
          unread={unread ?? 0}
        />
        {children}
      </main>
    </div>
  );
}
