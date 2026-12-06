import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MEMBERSHIP_PRICE_LINE, canAccess, type AccessLevel } from "@ck/core";
import { Flash, H1, Panel, Status } from "@/components/admin/ui";
import { CONTENT, requireStaff } from "@/lib/admin";
import { Paywall } from "@/components/app/Paywall";

export const metadata: Metadata = { title: "Preview" };

/** Shows how a program looks to a free member or a paying member, without logging in as them. */
export default async function Preview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ as?: string }>;
}) {
  const { id } = await params;
  const { as } = await searchParams;
  const { supabase } = await requireStaff([...CONTENT, "coach"]);
  const viewer = {
    entitlement: as === "member" ? ("ck_member" as const) : ("free" as const),
    staffRoles: [],
  };
  const { data: p } = await supabase
    .from("programs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();
  const { data: sections } = await supabase
    .from("program_sections")
    .select("id,title,section_type")
    .eq("program_id", id)
    .order("order_index");
  const ids = (sections ?? []).map((s: { id: string }) => s.id);
  const { data: lessons } = ids.length
    ? await supabase
        .from("lessons")
        .select("title,section_id,access_override,duration_minutes,published")
        .in("section_id", ids)
        .order("order_index")
    : { data: [] };
  const forMembers = p.members_included !== false;
  const allowed = canAccess(viewer, p.access_level as AccessLevel, null, forMembers);
  const free = viewer.entitlement === "free";
  const secs = (sections ?? []) as { id: string; title: string; section_type?: string }[];
  const all = (lessons ?? []) as {
    title: string;
    section_id: string;
    access_override: AccessLevel | null;
    duration_minutes: number | null;
    published: boolean;
  }[];
  const open = (l: (typeof all)[number]) =>
    canAccess(
      viewer,
      l.access_override ?? (p.access_level as AccessLevel),
      null,
      forMembers,
    );
  const isHeading = (s: (typeof secs)[number]) =>
    s.section_type === "phase" && !all.some((l) => l.section_id === s.id);
  const weeks = secs.filter((s) => !isHeading(s));
  const minutes = all.reduce((a, l) => a + (l.duration_minutes ?? 0), 0);
  const openCount = all.filter(open).length;
  const COLORS = ["#5B4BD6", "#2E7FC0", "#D9578A", "#2F8A4E", "#C79A3B", "#D9772A"];

  // Phases are headings; the weeks after each one sit under it.
  const groups: { phase: (typeof secs)[number] | null; items: typeof secs }[] = [];
  for (const s of secs) {
    if (isHeading(s)) groups.push({ phase: s, items: [] });
    else {
      if (!groups.length) groups.push({ phase: null, items: [] });
      groups[groups.length - 1].items.push(s);
    }
  }
  const weekNo = new Map(weeks.map((s, i) => [s.id, i + 1]));

  const chip = (on: boolean) =>
    `inline-flex min-h-9 items-center rounded-full px-3 text-xs font-bold ${on ? "bg-brand text-on-brand shadow-sm" : "bg-white text-brand ring-1 ring-[#dfe3ec] hover:ring-brand/40"}`;
  return (
    <>
      <H1
        sub="How the training appears to that kind of member."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/programs/${id}/preview`}
              aria-current={free ? "page" : undefined}
              className={chip(free)}
            >
              As a Free member
            </Link>
            <Link
              href={`/admin/programs/${id}/preview?as=member`}
              aria-current={!free ? "page" : undefined}
              className={chip(!free)}
            >
              As a Member
            </Link>
            <Link
              href={`/admin/programs/${id}`}
              className="text-sm font-bold text-brand underline"
            >
              Back to editor
            </Link>
          </div>
        }
      >
        Preview as {free ? "a Free member" : "a Member"}
      </H1>
      <Flash>
        This is how the training appears to that kind of member. Drafts are shown here,
        but members only see published trainings.
      </Flash>

      <section className="overflow-hidden rounded-2xl bg-brand text-white shadow-[0_8px_30px_rgba(20,27,54,0.18)]">
        <div className="flex flex-wrap items-start gap-5 p-5 sm:p-6">
          <span
            className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent font-display text-2xl text-on-accent"
            aria-hidden="true"
          >
            {String(p.title ?? "?").charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/60">
              Training
            </p>
            <h2 className="font-display text-[26px] leading-tight">{p.title}</h2>
            {p.short_description ? (
              <p className="mt-1 text-sm text-white/75">{p.short_description}</p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${allowed ? "bg-[#2F8A4E] text-white" : "bg-[#D9578A] text-white"}`}
              >
                {allowed ? "Open to this member" : "Locked for this member"}
              </span>
              {!p.published ? (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold">
                  Draft
                </span>
              ) : null}
              {!forMembers ? (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold">
                  Selected members only
                </span>
              ) : null}
            </div>
          </div>
          <span
            className={`inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-bold ${allowed ? "bg-accent text-on-accent" : "bg-white/12 ring-1 ring-white/20"}`}
          >
            {allowed ? "Button: Start training" : "🔒 Sees the membership offer"}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t border-white/10 bg-white/5 px-5 py-4 sm:grid-cols-4 sm:px-6">
          {[
            ["Weeks or modules", String(weeks.length)],
            ["Lessons", String(all.length)],
            ["Open to this member", `${openCount} of ${all.length}`],
            ["Total time", minutes ? `${minutes} min` : "-"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                {k}
              </dt>
              <dd className="text-sm font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className={`grid gap-4 ${!allowed ? "lg:grid-cols-3" : ""}`}>
        {p.long_description ? (
          <Panel title="About this training" className={!allowed ? "lg:col-span-2" : ""}>
            <p className="whitespace-pre-line text-sm">{p.long_description}</p>
          </Panel>
        ) : null}
        {!allowed ? (
          <Panel title="What this member sees instead">
            <div className="max-w-sm">
              <Paywall price={`${MEMBERSHIP_PRICE_LINE}.`} showCta={false} />
            </div>
          </Panel>
        ) : null}
      </div>

      {groups.map((g, gi) => (
        <section key={g.phase?.id ?? `g${gi}`} className="grid gap-3">
          {g.phase ? (
            <h2 className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand">
              {g.phase.title}
              <span className="ml-2 text-xs font-semibold text-white/60">
                {g.items.length} {g.items.length === 1 ? "week" : "weeks"}
              </span>
            </h2>
          ) : null}
          {g.items.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {g.items.map((s) => {
                const no = weekNo.get(s.id) ?? 0;
                const color = COLORS[(no - 1) % COLORS.length];
                const mine = all.filter((l) => l.section_id === s.id);
                const mins = mine.reduce((a, l) => a + (l.duration_minutes ?? 0), 0);
                return (
                  <article
                    key={s.id}
                    className="rounded-2xl bg-white p-4 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]"
                  >
                    <header className="flex items-center gap-3">
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-xl font-display text-white"
                        style={{ background: color }}
                        aria-hidden="true"
                      >
                        {no}
                      </span>
                      <span className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-base text-brand">
                          {s.title}
                        </h3>
                        <span className="text-xs text-muted">
                          {mine.length} {mine.length === 1 ? "lesson" : "lessons"}
                          {mins ? ` · ${mins} min` : ""}
                        </span>
                      </span>
                    </header>
                    {mine.length ? (
                      <ul className="mt-3 grid gap-1.5 text-sm">
                        {mine.map((l, li) => {
                          const ok = open(l);
                          return (
                            <li
                              key={`${l.title}-${li}`}
                              className="flex items-center gap-2 rounded-xl bg-[#f7f8fb] px-3 py-2"
                            >
                              <span
                                className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] ${ok ? "bg-white text-brand ring-1 ring-[#dfe3ec]" : "bg-[#f6dcd7]"}`}
                                aria-label={ok ? "Open" : "Locked"}
                              >
                                {ok ? "▶" : "🔒"}
                              </span>
                              <span
                                className={`min-w-0 flex-1 ${ok ? "" : "text-muted"}`}
                              >
                                {l.title}
                              </span>
                              {!l.published ? <Status tone="mute">Hidden</Status> : null}
                              {l.duration_minutes ? (
                                <span className="shrink-0 text-xs text-muted">
                                  {l.duration_minutes} min
                                </span>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-3 text-sm text-muted">No lessons yet.</p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>
      ))}
    </>
  );
}
