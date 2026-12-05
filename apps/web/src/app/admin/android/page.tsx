import type { Metadata } from "next";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { Flash, H1, Panel } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin";
import { r2Configured, readText } from "@/lib/r2";

export const metadata: Metadata = { title: "Android test app" };
export const dynamic = "force-dynamic";

interface Build {
  builtAt: string;
  commit: string;
  version: string;
  run: number;
  bytes: number;
}

/** Download the Android test app on an Android phone (before Google Play is set up). */
export default async function AndroidTestPage() {
  await requireStaff(["owner", "admin", "coach", "content_manager", "support"]);
  let build: Build | null = null;
  if (r2Configured()) {
    try {
      const raw = await readText("android/latest.json");
      build = raw ? (JSON.parse(raw) as Build) : null;
    } catch {
      build = null;
    }
  }
  const when = build
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Vancouver",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(build.builtAt))
    : "";
  return (
    <>
      <H1 sub="Download the latest test build of the app on an Android phone, before it is in Google Play.">
        Android test app
      </H1>
      {build ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            icon={STAT_ICONS.bolt}
            color="#2F8A4E"
            label="Version"
            value={build.version}
            note={<span className="text-muted">build {build.run}</span>}
          />
          <StatCard
            icon={STAT_ICONS.clock}
            color="#2E7FC0"
            label="Made"
            value={<span className="text-xl">{when}</span>}
            note={<span className="text-muted">Vancouver time</span>}
          />
          <StatCard
            icon={STAT_ICONS.inbox}
            color="#C79A3B"
            label="Download size"
            value={`${(build.bytes / 1e6).toFixed(1)} MB`}
            note={<span className="text-muted">use Wi-Fi if you can</span>}
          />
          <StatCard
            icon={STAT_ICONS.stop}
            color="#8a90a6"
            label="Google Play"
            value="Not yet"
            note={<span className="text-muted">test build only</span>}
          />
        </div>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {build ? (
          <Panel title="Latest test build">
            <p className="text-sm">
              Version {build.version} (build {build.run}, code {build.commit}), made{" "}
              {when}, {(build.bytes / 1e6).toFixed(1)} MB.
            </p>
            <a
              href="/api/admin/android"
              className="mt-3 inline-flex min-h-11 items-center rounded-button bg-brand px-4 text-sm font-bold text-on-brand"
            >
              Download the Android app
            </a>
          </Panel>
        ) : (
          <Flash bad>
            No Android test build yet. It is made on GitHub (Actions, &quot;Android test
            app&quot;).
          </Flash>
        )}
        <Panel title="How to install it on an Android phone">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>
              On the Android phone, sign in to this admin page in Chrome and tap Download.
            </li>
            <li>
              Open the downloaded file. Android asks to allow installing apps from Chrome:
              tap Settings, switch on &quot;Allow from this source&quot;, go back and tap
              Install.
            </li>
            <li>
              If Play Protect warns about an unknown app, tap &quot;More details&quot; and
              &quot;Install anyway&quot; (this test build is not in Google Play yet).
            </li>
            <li>
              Each new test build may need the old one removed first (long-press the app
              icon, Uninstall).
            </li>
          </ol>
          <p className="mt-2 text-xs text-muted">
            Push notifications are not in the Android app yet (they need a Firebase
            project). Apple Health is iPhone only. Everything else is the same live app.
          </p>
        </Panel>
      </div>
    </>
  );
}
