import type { Metadata } from "next";
import Link from "next/link";
import { KB_GROUPS, KB_PATHS, searchGuides, type Guide } from "@ck/core";
import { Flash, H1, Panel, btnCls, aInput } from "@/components/admin/ui";
import { ALL_STAFF, OPS, requireStaff } from "@/lib/admin";
import { guidesFor } from "@/lib/knowledge";

export const metadata: Metadata = { title: "Knowledge base" };

function Row({ g }: { g: Guide }) {
  return (
    <li className="border-t border-[#e3e5ee] first:border-t-0">
      <Link
        href={`/admin/guides/${g.slug}`}
        className="flex items-baseline justify-between gap-3 py-2.5 text-[15px] font-semibold text-brand hover:underline"
      >
        {g.title}
        <span className="shrink-0 text-xs font-medium text-muted">{g.minutes} min</span>
      </Link>
    </li>
  );
}

export default async function GuidesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; removed?: string }>;
}) {
  const sp = await searchParams;
  const { roles } = await requireStaff(ALL_STAFF);
  const ops = roles.some((r) => OPS.includes(r));
  const guides = await guidesFor(roles);
  const q = (sp.q ?? "").trim().slice(0, 100);
  const found = q ? searchGuides(q, guides) : [];
  const mine = KB_PATHS.filter((p) => p.roles.some((r) => roles.includes(r as never)));
  const paths = ops ? KB_PATHS : mine;
  const by = new Map(guides.map((g) => [g.slug, g]));
  return (
    <>
      <H1
        sub="How to do every job in Admin, step by step. The Assistant answers from these guides too."
        right={
          ops ? (
            <Link href="/admin/guides/new" className={btnCls("primary")}>
              Write a guide
            </Link>
          ) : null
        }
      >
        Knowledge base
      </H1>
      {sp.removed ? (
        <Flash>Guide removed, or put back to its original words.</Flash>
      ) : null}
      <form action="/admin/guides" role="search" className="flex max-w-2xl gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="What do you need to do? For example: block a holiday"
          aria-label="Search the guides"
          className={`${aInput} min-h-12 text-base`}
        />
        <button className={btnCls("primary", "min-h-12")}>Search</button>
      </form>

      {q ? (
        <Panel title={found.length ? `Guides for "${q}"` : undefined}>
          {found.length ? (
            <ul>
              {found.map((g) => (
                <Row key={g.slug} g={g} />
              ))}
            </ul>
          ) : (
            <p className="text-[15px]">
              No guide mentions &quot;{q}&quot;. Ask the Assistant: if it does not know
              either, it adds the question to the owners&apos; list.
            </p>
          )}
          <p className="mt-3 text-sm">
            <Link href="/admin/guides" className="font-semibold underline">
              Show every guide
            </Link>
          </p>
        </Panel>
      ) : (
        <>
          <section
            aria-labelledby="paths"
            className="rounded-[14px] bg-[#f7f0dc] px-5 py-5 md:px-6"
          >
            <h2 id="paths" className="font-display text-xl text-brand">
              {ops
                ? "New to the team? Read these in order"
                : "Read these first, in order"}
            </h2>
            <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
              {paths.map((p) => (
                <div key={p.key}>
                  <h3 className="mb-1 text-sm font-bold text-[#6a4f08]">{p.label}</h3>
                  <ol className="list-decimal pl-5 text-[15px] marker:text-[#6a4f08]">
                    {p.slugs
                      .map((s) => by.get(s))
                      .filter((g): g is Guide => Boolean(g))
                      .map((g) => (
                        <li key={g.slug} className="py-1">
                          <Link
                            href={`/admin/guides/${g.slug}`}
                            className="font-semibold text-brand hover:underline"
                          >
                            {g.title}
                          </Link>
                        </li>
                      ))}
                  </ol>
                </div>
              ))}
            </div>
          </section>
          <div className="gap-4 md:columns-2 xl:columns-3">
            {KB_GROUPS.map((grp) => {
              const list = guides.filter((g) => g.place === grp.key);
              if (!list.length) return null;
              return (
                <Panel
                  key={grp.key}
                  title={grp.label}
                  className="mb-4 break-inside-avoid"
                >
                  <ul>
                    {list.map((g) => (
                      <Row key={g.slug} g={g} />
                    ))}
                  </ul>
                </Panel>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
