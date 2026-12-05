import type { Metadata } from "next";
import Link from "next/link";
import { VIDEO_STATE_LABELS, videoOverview, type VideoState } from "@ck/core";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, Status, Table, td } from "@/components/admin/ui";
import { CONTENT, requireStaff } from "@/lib/admin";
import { jobConfigured } from "@/lib/hls";
import { prepareVideos } from "./actions";

export const metadata: Metadata = { title: "Video streaming" };

const TONE: Record<VideoState, "ok" | "warn" | "bad" | "mute"> = {
  failed: "bad",
  stuck: "bad",
  processing: "warn",
  queued: "warn",
  not_prepared: "mute",
  ready: "ok",
};
const FILTERS = [
  ["all", "All videos", "#141B36"],
  ["working", "In progress", "#C79A3B"],
  ["attention", "Needs attention", "#D9772A"],
  ["ready", "Ready", "#2F8A4E"],
] as const;
const ICON = {
  ready: "M12 3a9 9 0 100 18 9 9 0 000-18zM8 12l3 3 5-6",
  alert: "M12 3l9 16H3zM12 10v4M12 17h.01",
  film: "M4 5h16v14H4zM4 9h16M4 15h16M8 5v4M16 5v4M8 15v4M16 15v4",
};
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-CA", {
        timeZone: "America/Vancouver",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "-";

/**
 * Every uploaded video and its smooth-streaming state in one place: after uploading one or twenty
 * videos, or cloning a training, owners see what is converting, what is ready and what failed.
 */
export default async function AdminVideos({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; started?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(CONTENT);
  const [lessons, programs, renditions] = await Promise.all([
    // Lessons belong to a week/module (program_sections), which belongs to a training.
    db
      .from("lessons")
      .select("id,title,video_key,program_sections(program_id)")
      .not("video_key", "is", null),
    db.from("programs").select("id,title"),
    db.from("video_renditions").select("video_key,status,error,updated_at"),
  ]);
  const lessonRows = (
    (lessons.data ?? []) as unknown as {
      id: string;
      title: string;
      video_key: string | null;
      program_sections: { program_id: string } | { program_id: string }[] | null;
    }[]
  ).map((l) => {
    const sec = Array.isArray(l.program_sections)
      ? l.program_sections[0]
      : l.program_sections;
    return {
      id: l.id,
      title: l.title,
      video_key: l.video_key,
      program_id: sec?.program_id ?? "",
    };
  });
  const { rows, counts } = videoOverview(
    lessonRows,
    (programs.data ?? []) as never,
    renditions.error ? [] : ((renditions.data ?? []) as never),
  );
  const show = FILTERS.some(([k]) => k === sp.show) ? sp.show : "all";
  const shown = rows.filter((r) =>
    show === "working"
      ? r.state === "processing" || r.state === "queued"
      : show === "attention"
        ? r.state === "failed" || r.state === "stuck" || r.state === "not_prepared"
        : show === "ready"
          ? r.state === "ready"
          : true,
  );
  const working = counts.processing + counts.queued;
  const filterCount: Record<string, number> = {
    all: rows.length,
    working,
    attention: counts.failed + counts.stuck + counts.not_prepared,
    ready: counts.ready,
  };
  const auto = jobConfigured();

  return (
    <>
      {working ? <AutoRefresh seconds={30} /> : null}
      <H1
        sub="Every uploaded lesson video and whether its smooth-streaming versions are ready."
        right={
          <form action={prepareVideos}>
            <ABtn variant="primary">Prepare every video that is not ready</ABtn>
          </form>
        }
      >
        Video streaming
      </H1>
      {sp.started ? (
        <Flash>
          Started. Each video takes roughly as long as it plays; this page updates by
          itself.
        </Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          Could not start the job. Check GITHUB_ACTIONS_TOKEN in Vercel, or run it from
          GitHub -&gt; Actions -&gt; Video streaming versions.
        </Flash>
      ) : null}
      {lessons.error ? (
        <Flash bad>Could not load the lessons. Please reload.</Flash>
      ) : null}
      {renditions.error ? (
        <Flash bad>Run SQL 0029 (video streaming) in Supabase to see the status.</Flash>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon={ICON.ready}
          color="#2F8A4E"
          label="Ready"
          value={counts.ready}
          note={<span className="text-muted">smooth on any connection</span>}
        />
        <StatCard
          icon={STAT_ICONS.clock}
          color="#C79A3B"
          label="Converting or waiting"
          value={working}
          note={<span className="text-muted">about as long as the video plays</span>}
        />
        <StatCard
          icon={ICON.alert}
          color="#D9772A"
          label="Failed or stuck"
          value={counts.failed + counts.stuck}
          note={
            <span className={counts.failed + counts.stuck ? "text-danger" : "text-muted"}>
              {counts.failed + counts.stuck ? "Press Try again below" : "All good"}
            </span>
          }
        />
        <StatCard
          icon={ICON.film}
          color="#5B4BD6"
          label="Not prepared yet"
          value={counts.not_prepared}
          note={<span className="text-muted">members watch the original</span>}
        />
      </div>

      <nav aria-label="Filter videos" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {FILTERS.map(([k, label, color]) => {
          const on = show === k;
          return (
            <Link
              key={k}
              href={k === "all" ? "/admin/videos" : `/admin/videos?show=${k}`}
              aria-current={on ? "page" : undefined}
              className={`rounded-2xl p-3 ring-1 transition ${on ? "text-white shadow-[0_6px_18px_rgba(20,27,54,0.18)] ring-transparent" : "bg-white ring-[#eef0f5] hover:ring-line"}`}
              style={on ? { background: color } : undefined}
            >
              <span
                className="block font-display text-2xl leading-none"
                style={on ? undefined : { color }}
              >
                {filterCount[k] ?? 0}
              </span>
              <span className={`mt-1 block text-xs font-bold ${on ? "" : "text-muted"}`}>
                {label}
              </span>
            </Link>
          );
        })}
      </nav>

      <p className="rounded-2xl bg-page p-4 text-xs text-muted">
        After an upload the conversion starts by itself
        {auto ? "" : " (once GITHUB_ACTIONS_TOKEN is in Vercel)"}, and every 6 hours
        anything still not ready is picked up automatically. A video takes roughly as long
        as it plays (a 30-minute video: about 30 to 45 minutes). Until a video is ready,
        members watch the original file. A cloned lesson uses the same video, so it is
        listed under the same row.
        {working
          ? " This page refreshes every 30 seconds while something is converting."
          : ""}
      </p>

      <Panel title={`${shown.length} video${shown.length === 1 ? "" : "s"}`}>
        {shown.length === 0 ? (
          <p className="text-sm text-muted">Nothing here.</p>
        ) : (
          <Table head={["Video", "Used in", "Status", "Uploaded", "Last change", ""]}>
            {shown.map((r) => (
              <tr key={r.videoKey}>
                <td className={td}>
                  <span className="font-bold text-brand">{r.fileName}</span>
                </td>
                <td className={td}>
                  {r.lessons.map((l) => (
                    <Link
                      key={l.id}
                      href={`/admin/programs/${l.programId}?lesson=${l.id}`}
                      className="block text-xs underline"
                    >
                      {l.programTitle}: {l.title}
                    </Link>
                  ))}
                </td>
                <td className={td}>
                  <Status tone={TONE[r.state]}>{VIDEO_STATE_LABELS[r.state]}</Status>
                  {r.error ? (
                    <span className="mt-1 block text-xs text-danger">{r.error}</span>
                  ) : null}
                </td>
                <td className={`${td} text-xs`}>{when(r.uploadedAt)}</td>
                <td className={`${td} text-xs`}>{when(r.updatedAt)}</td>
                <td className={td}>
                  {r.state === "ready" ||
                  r.state === "processing" ||
                  r.state === "queued" ? null : (
                    <form action={prepareVideos}>
                      <input type="hidden" name="video_key" value={r.videoKey} />
                      <ABtn>
                        {r.state === "not_prepared" ? "Prepare now" : "Try again"}
                      </ABtn>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </>
  );
}
