/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { ABtn, Flash, H1, Panel, Status, Table, aInput, td } from "@/components/admin/ui";
import { CONTENT, requireStaff } from "@/lib/admin";
import { createProgram, updateProgramAccess } from "../actions";

export const metadata: Metadata = { title: "Trainings" };

export default async function AdminPrograms({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireStaff([...CONTENT, "coach"]);
  const { data } = await supabase
    .from("programs")
    .select("*")
    .order("sort_order")
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as {
    id: string;
    title: string;
    slug: string;
    access_level: string;
    published: boolean;
    featured: boolean;
    duration_label: string | null;
    cover_path: string | null;
    members_included?: boolean;
  }[];
  // Rows hold a dropdown and buttons, so centre every cell vertically to keep them in line.
  const tdm = td.replace("align-top", "align-middle");
  return (
    <>
      <H1
        right={
          <Link
            href="/admin/programs/import"
            className="text-sm font-bold text-brand underline"
          >
            Import from spreadsheet
          </Link>
        }
      >
        Trainings and content
      </H1>
      {sp.error ? <Flash bad>Please enter a training title.</Flash> : null}
      <Panel title="New training">
        <form action={createProgram} className="flex flex-wrap items-end gap-2">
          <label className="min-w-60 flex-1 text-xs font-bold text-brand">
            Title
            <input
              name="title"
              required
              maxLength={120}
              className={aInput}
              placeholder="For example, 8-Week Strength Builder"
            />
          </label>
          <ABtn variant="primary">Create draft</ABtn>
        </form>
      </Panel>
      <Panel>
        <Table head={["Training", "Access", "Duration", "Status", ""]}>
          {rows.map((p) => (
            <tr key={p.id}>
              <td className={tdm}>
                <div className="flex items-center gap-3">
                  {p.cover_path ? (
                    <img
                      src={`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/program-thumbnails/${p.cover_path}`}
                      alt=""
                      className="size-10 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="grid size-10 place-items-center rounded-lg bg-page text-[10px] text-muted">
                      No image
                    </span>
                  )}
                  <div>
                    <Link
                      href={`/admin/programs/${p.id}`}
                      className="font-bold text-brand hover:underline focus-visible:underline"
                    >
                      {p.title}
                    </Link>
                    {p.featured ? (
                      <span className="ml-2 text-xs text-muted">featured</span>
                    ) : null}
                    {p.members_included === false ? (
                      <span className="ml-2 text-xs text-muted">
                        selected members only
                      </span>
                    ) : null}
                    <span className="block text-xs text-muted">/{p.slug}</span>
                  </div>
                </div>
              </td>
              <td className={tdm}>
                <form
                  action={updateProgramAccess.bind(null, p.id)}
                  className="flex items-center gap-1"
                >
                  <select
                    name="access_level"
                    defaultValue={p.access_level}
                    aria-label={`Access for ${p.title}`}
                    className="min-h-9 rounded-lg border border-[#dfe3ec] bg-surface px-2 text-xs"
                  >
                    <option value="free">Free</option>
                    <option value="member">Member</option>
                    <option value="premium_preview">Premium preview</option>
                    <option value="coach_only">Coach only</option>
                    <option value="hidden">Hidden</option>
                  </select>
                  <ABtn variant="ghost" className="min-h-9 px-3">
                    Set
                  </ABtn>
                </form>
              </td>
              <td className={`${tdm} whitespace-nowrap`}>{p.duration_label ?? "-"}</td>
              <td className={`${tdm} whitespace-nowrap`}>
                <Status tone={p.published ? "ok" : "warn"}>
                  {p.published ? "Published" : "Draft"}
                </Status>
              </td>
              <td className={`${tdm} whitespace-nowrap text-right`}>
                <Link
                  className="font-bold text-brand underline"
                  href={`/admin/programs/${p.id}`}
                >
                  Edit
                </Link>
              </td>
            </tr>
          ))}
        </Table>
        {rows.length === 0 ? (
          <p className="py-3 text-sm text-muted">
            No trainings yet. Create the first one above.
          </p>
        ) : null}
      </Panel>
    </>
  );
}
