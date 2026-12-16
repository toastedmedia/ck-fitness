import type { Metadata } from "next";
import Link from "next/link";
import { DIET_LABELS, dayKey, mealPlanBlocks, type DietKey } from "@ck/core";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin";
import { deleteMealPlan, saveMealPlan, toggleMealPlan } from "../actions";

export const metadata: Metadata = { title: "Meal plans" };

interface Row {
  id: string;
  title: string;
  diet: DietKey;
  body: string;
  starts_on: string;
  ends_on: string | null;
  published: boolean;
  notify_on: string | null;
  notified_at: string | null;
}

export default async function AdminMealPlans({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; edit?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireStaff(["owner", "admin", "coach", "content_manager"]);
  const { data, error } = await supabase
    .from("diet_plans")
    .select("*")
    .order("starts_on", { ascending: false });
  const rows = (data ?? []) as Row[];
  const edit = rows.find((r) => r.id === sp.edit) ?? null;
  const today = dayKey(new Date(), "America/Vancouver");
  const state = (r: Row) =>
    !r.published
      ? (["mute", "Draft"] as const)
      : r.starts_on > today
        ? (["warn", "Scheduled"] as const)
        : r.ends_on && r.ends_on < today
          ? (["mute", "Ended"] as const)
          : (["ok", "Live"] as const);
  const preview = edit ? mealPlanBlocks(edit.body) : [];
  const n = (k: string) => rows.filter((r) => state(r)[1] === k).length;
  const emailsWaiting = rows.filter((r) => r.notify_on && !r.notified_at).length;
  const DIET_COLOR: Record<string, string> = {
    vegetarian: "#2F8A4E",
    non_vegetarian: "#D9772A",
  };
  return (
    <>
      <H1 sub="Weekly or monthly eating plans, one per diet, shown to members under My Week and on Home.">
        Meal plans
      </H1>
      <p className="text-sm text-muted">
        Each member automatically sees the plan that matches the food preference from
        their sign-up questionnaire (they can change it themselves, and you can correct it
        on their client page).
      </p>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {error ? (
        <Flash bad>
          Meal plans are not ready yet. Run the latest database update (0025).
        </Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          {sp.error === "dates"
            ? "Choose a diet and a start date."
            : sp.error === "missing"
              ? "Add a title and the plan text."
              : "Could not save. Try again."}
        </Flash>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon="M12 3a9 9 0 100 18 9 9 0 000-18zM8 12l3 3 5-6"
          color="#2F8A4E"
          label="Live now"
          value={n("Live")}
          note={<span className="text-muted">members see these today</span>}
        />
        <StatCard
          icon={STAT_ICONS.clock}
          color="#2E7FC0"
          label="Scheduled"
          value={n("Scheduled")}
          note={<span className="text-muted">start on a later day</span>}
        />
        <StatCard
          icon="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"
          color="#C79A3B"
          label="Drafts"
          value={n("Draft")}
          note={<span className="text-muted">not published yet</span>}
        />
        <StatCard
          icon={STAT_ICONS.mail}
          color="#5B4BD6"
          label="Emails waiting"
          value={emailsWaiting}
          note={<span className="text-muted">sent on their notify day</span>}
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:items-start">
        <Panel title="Your meal plans">
          {rows.length === 0 ? (
            <p className="text-sm text-muted">No meal plans yet.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {rows.map((r) => {
                const [tone, label] = state(r);
                return (
                  <li
                    key={r.id}
                    className={`flex flex-col gap-3 rounded-2xl border-l-4 bg-page p-4 ${edit?.id === r.id ? "ring-2 ring-accent" : ""}`}
                    style={{ borderColor: DIET_COLOR[r.diet] ?? "#141B36" }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <b className="font-display text-base leading-tight text-brand">
                        {r.title}
                      </b>
                      <Status tone={tone}>{label}</Status>
                    </div>
                    <dl className="grid gap-1 text-xs">
                      <div className="flex gap-2">
                        <dt className="w-14 shrink-0 font-semibold text-muted">Diet</dt>
                        <dd className="font-bold" style={{ color: DIET_COLOR[r.diet] }}>
                          {DIET_LABELS[r.diet]}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="w-14 shrink-0 font-semibold text-muted">Dates</dt>
                        <dd className="text-brand">
                          from {r.starts_on}
                          {r.ends_on ? ` to ${r.ends_on}` : ""}
                        </dd>
                      </div>
                      {r.notify_on ? (
                        <div className="flex gap-2">
                          <dt className="w-14 shrink-0 font-semibold text-muted">
                            Email
                          </dt>
                          <dd className="text-brand">
                            {r.notified_at ? "sent" : `on ${r.notify_on}`}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/admin/meal-plans?edit=${r.id}`}
                        className="inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand"
                      >
                        Edit
                      </Link>
                      <form action={toggleMealPlan.bind(null, r.id, !r.published)}>
                        <ABtn>{r.published ? "Unpublish" : "Publish"}</ABtn>
                      </form>
                      <form action={deleteMealPlan.bind(null, r.id)}>
                        <ABtn variant="danger">Delete</ABtn>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel
          title={edit ? "Edit meal plan" : "New meal plan"}
          className={edit ? "order-first xl:order-none" : ""}
        >
          <form
            action={saveMealPlan}
            className="grid gap-3 md:grid-cols-2"
            key={edit?.id ?? "new"}
          >
            <input type="hidden" name="id" value={edit?.id ?? ""} />
            <label className="text-xs font-bold text-brand md:col-span-2">
              Title (for example: Week of Nov 3 or November plan)
              <input
                name="title"
                required
                maxLength={120}
                defaultValue={edit?.title ?? ""}
                className={`${aInput} mt-1 font-normal`}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Diet
              <select
                name="diet"
                defaultValue={edit?.diet ?? "vegetarian"}
                className={`${aInput} mt-1 font-normal`}
              >
                <option value="vegetarian">Vegetarian</option>
                <option value="non_vegetarian">Non-vegetarian</option>
              </select>
            </label>
            <label className="text-xs font-bold text-brand">
              Shows from
              <input
                type="date"
                name="starts_on"
                required
                defaultValue={edit?.starts_on ?? today}
                className={`${aInput} mt-1 font-normal`}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Last day (optional; the next plan replaces it anyway)
              <input
                type="date"
                name="ends_on"
                defaultValue={edit?.ends_on ?? ""}
                className={`${aInput} mt-1 font-normal`}
              />
            </label>
            <label className="text-xs font-bold text-brand">
              Email and notify members on (optional)
              <input
                type="date"
                name="notify_on"
                defaultValue={edit?.notify_on ?? ""}
                className={`${aInput} mt-1 font-normal`}
              />
              <span className="mt-1 block font-normal text-muted">
                {edit?.notified_at
                  ? "Already sent."
                  : "Sent that morning (about 8 am Vancouver) to members whose Email switch is on, and shown in their notifications. Only once."}
              </span>
            </label>
            <label className="text-xs font-bold text-brand md:col-span-2">
              Plan text. Paste it in: a line starting with # is a heading (a day or a
              meal), lines starting with - are bullet items (food and portion), a blank
              line starts a new paragraph.
              <textarea
                name="body"
                required
                rows={16}
                maxLength={20000}
                defaultValue={
                  edit?.body ??
                  "# Monday\n- Breakfast: 1 cup oats, 1 banana, 6 almonds\n- Lunch: 2 rotis, 1 cup dal, salad\n- Dinner: 1 cup paneer curry, 1 cup vegetables\n\nDrink 2.5 litres of water a day."
                }
                className={`${aInput} mt-1 py-2 font-normal`}
              />
            </label>
            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input
                type="checkbox"
                name="published"
                defaultChecked={edit?.published ?? false}
                className="size-4 accent-brand"
              />
              Published (members can see it from its start date)
            </label>
            <div className="flex gap-2 md:col-span-2">
              <ABtn variant="primary">{edit ? "Save changes" : "Add meal plan"}</ABtn>
              {edit ? (
                <Link
                  href="/admin/meal-plans"
                  className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
                >
                  Cancel
                </Link>
              ) : null}
            </div>
          </form>
          {edit ? (
            <div className="mt-4 rounded-xl border border-line bg-bg p-3 text-sm">
              <p className="mb-2 text-xs font-bold text-brand">
                Saved version, as members see it
              </p>
              {preview.map((b, i) =>
                b.type === "h" ? (
                  <h3 key={i} className="mt-3 font-bold text-brand">
                    {b.text}
                  </h3>
                ) : b.type === "ul" ? (
                  <ul key={i} className="ml-5 list-disc">
                    {b.items.map((t, j) => (
                      <li key={j}>{t}</li>
                    ))}
                  </ul>
                ) : (
                  <p key={i} className="mt-2">
                    {b.text}
                  </p>
                ),
              )}
            </div>
          ) : null}
        </Panel>
      </div>
    </>
  );
}
