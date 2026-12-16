import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuideBody, GuideMeta } from "@/components/admin/Guides";
import { Back, Flash, H1, Panel } from "@/components/admin/ui";
import { ALL_STAFF, requireStaff } from "@/lib/admin";
import { guidesFor } from "@/lib/knowledge";

export const metadata: Metadata = { title: "Guide" };

export default async function GuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { roles } = await requireStaff(ALL_STAFF);
  const guides = await guidesFor(roles);
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) notFound();
  const more = guides.filter((g) => g.place === guide.place && g.slug !== slug);
  return (
    <>
      <Back href="/admin/guides">Knowledge base</Back>
      <H1 how={false} sub={<GuideMeta guide={guide} />}>
        {guide.title}
      </H1>
      {sp.saved ? <Flash>Saved. The Assistant uses it from now on.</Flash> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Panel>
          <GuideBody guide={guide} />
        </Panel>
        {more.length ? (
          <Panel title="More about this">
            <ul>
              {more.map((g) => (
                <li key={g.slug} className="border-t border-[#e3e5ee] first:border-t-0">
                  <Link
                    href={`/admin/guides/${g.slug}`}
                    className="block py-2.5 text-[15px] font-semibold text-brand hover:underline"
                  >
                    {g.title}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
