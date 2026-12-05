import { FilePick } from "@/components/admin/FilePick";
import type { Metadata } from "next";
import Link from "next/link";
import { ABtn, Flash, H1, Panel, aInput } from "@/components/admin/ui";
import { CONTENT, requireStaff } from "@/lib/admin";
import { importPrograms } from "../../actions";

export const metadata: Metadata = { title: "Import trainings" };

export default async function ImportPrograms({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; problems?: string }>;
}) {
  const sp = await searchParams;
  await requireStaff(CONTENT);
  const [programs, lessons] = (sp.done ?? "").split("-");
  const notes = (sp.problems ?? "").split("|").filter(Boolean);
  return (
    <>
      <H1
        right={
          <Link
            href="/admin/programs"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#dfe3ec] bg-white px-4 text-xs font-bold text-brand shadow-sm hover:border-brand/40"
          >
            Back to trainings
          </Link>
        }
        sub="Create many draft trainings at once from a spreadsheet with one row per lesson."
      >
        Import trainings
      </H1>
      {sp.done ? (
        <Flash>
          Created {programs} draft program(s) with {lessons} lesson(s). Nothing is
          published until you check and publish each one.
        </Flash>
      ) : null}
      {notes.length ? (
        <Panel title="Notes">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
        <Panel title="How it works">
          <ol className="flex flex-col gap-3 text-sm">
            {[
              <>Download the template, fill in one row per lesson, and save it as CSV.</>,
              <>
                Upload it here. Trainings are created as <b>drafts</b>, never published.
              </>,
              <>Rows marked Outdated or Duplicate, or not for Phase 1, are skipped.</>,
              <>
                Paste each Cloudflare video ID in the stream_video_id column, or add it
                later in the editor.
              </>,
            ].map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">
                  {i + 1}
                </span>
                <span className="pt-1 text-muted">{t}</span>
              </li>
            ))}
          </ol>
          <a
            href="/program-import-template.csv"
            download
            className="mt-4 inline-flex min-h-10 items-center rounded-xl border border-[#dfe3ec] bg-white px-4 text-xs font-bold text-brand shadow-sm hover:border-brand/40"
          >
            Download the template (CSV)
          </a>
        </Panel>
        <Panel title="Upload your training spreadsheet">
          <form
            action={importPrograms}
            className="flex flex-col gap-3"
            encType="multipart/form-data"
          >
            <div className="rounded-xl bg-page p-4">
              <FilePick name="file" accept=".csv,text/csv" label="Choose CSV file" />
            </div>
            <details>
              <summary className="cursor-pointer text-sm font-bold text-brand">
                Or paste the CSV text
              </summary>
              <textarea
                name="csv"
                rows={8}
                className={`${aInput} mt-2 py-2 font-mono text-xs`}
              />
            </details>
            <ABtn variant="primary" className="self-start">
              Import as drafts
            </ABtn>
          </form>
        </Panel>
      </div>
    </>
  );
}
