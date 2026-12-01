"use client";
import { useEffect, useState } from "react";
import { accuracyPct, summarizeAccuracy, type Macros } from "@ck/core";
import { ABtn, Flash, Panel, Table, Tile, aInput, td } from "@/components/admin/ui";
import { compressPhoto } from "@/lib/image-compress";
import { labEstimate, type LabRun } from "@/app/admin/nutrition-lab/actions";

const KEYS = ["calories", "protein", "carbs", "fat"] as const;
const LABELS = { calories: "Calories", protein: "Protein", carbs: "Carbs", fat: "Fat" };
const NAMES: Record<string, string> = {
  "claude-opus-5-5": "Opus 5.5",
  "claude-sonnet-5-5": "Sonnet 5.5",
};
const STORE = "ck-calorie-test";
/** The owners' bar for accepting the cheaper model. */
const BAR = 85;

interface Meal {
  id: string;
  name: string;
  note: string;
  actual: Record<(typeof KEYS)[number], string>;
  runs?: LabRun[];
  error?: string;
  /** Kept in memory only: photos are never stored. */
  image?: string;
  preview?: string;
}

const real = (m: Meal): Partial<Macros> =>
  Object.fromEntries(
    KEYS.filter((k) => Number(m.actual[k]) > 0).map((k) => [k, Number(m.actual[k])]),
  );

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Could not read the photo."));
    r.readAsDataURL(blob);
  });

export function AccuracyLab({ defaultEffort }: { defaultEffort: string }) {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [effort, setEffort] = useState(defaultEffort);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [loaded, setLoaded] = useState(false);

  // Results (never photos) survive a reload in this browser.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "[]") as Meal[];
      if (Array.isArray(saved)) setMeals(saved);
    } catch {
      /* private window or blocked storage: start empty */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify(
          meals.map((m) => ({ ...m, image: undefined, preview: undefined })),
        ),
      );
    } catch {
      /* storage full or blocked: the page still works */
    }
  }, [meals, loaded]);

  const update = (id: string, next: Partial<Meal>) =>
    setMeals((s) => s.map((m) => (m.id === id ? { ...m, ...next } : m)));

  async function addPhotos(files: FileList) {
    setProblem("");
    for (const file of Array.from(files)) {
      try {
        // The same size and quality a member's photo is sent at.
        const blob = await compressPhoto(file, 1280, 0.8);
        const image = await toBase64(blob);
        setMeals((s) => [
          ...s,
          {
            id: crypto.randomUUID(),
            name: file.name,
            note: "",
            actual: { calories: "", protein: "", carbs: "", fat: "" },
            image,
            preview: URL.createObjectURL(blob),
          },
        ]);
      } catch {
        setProblem(`Could not open ${file.name}.`);
      }
    }
  }

  const waiting = meals.filter((m) => !m.runs && (m.image || m.note.trim()));

  async function run() {
    setProblem("");
    for (const [n, m] of waiting.entries()) {
      setBusy(`Testing meal ${n + 1} of ${waiting.length}…`);
      try {
        const r = await labEstimate({
          imageBase64: m.image,
          description: m.note,
          effort,
        });
        update(m.id, r.ok ? { runs: r.runs, error: undefined } : { error: r.error });
      } catch {
        update(m.id, { error: "That one did not finish. Press Run test to try again." });
      }
    }
    setBusy("");
  }

  const models = [...new Set(meals.flatMap((m) => m.runs?.map((r) => r.model) ?? []))];
  const summary = models.map((model) => {
    const done = meals.flatMap((m) => {
      const r = m.runs?.find((x) => x.model === model);
      return r?.totals ? [{ actual: real(m), estimate: r.totals, run: r }] : [];
    });
    const avg = (v: number[]) =>
      v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    return {
      model,
      ...summarizeAccuracy(done),
      meals: done.length,
      failed: meals.filter((m) => m.runs?.some((r) => r.model === model && !r.ok)).length,
      seconds: avg(done.map((d) => d.run.seconds)),
      cost: avg(done.map((d) => d.run.costUsd).filter((c): c is number => c !== null)),
    };
  });

  function download() {
    const head = [
      "meal",
      "note",
      "model",
      ...KEYS.map((k) => `real_${k}`),
      ...KEYS.map((k) => `estimate_${k}`),
      "seconds",
      "cost_usd",
    ];
    const rows = meals.flatMap((m) =>
      (m.runs ?? []).map((r) => [
        m.name,
        m.note,
        r.model,
        ...KEYS.map((k) => m.actual[k]),
        ...KEYS.map((k) => r.totals?.[k] ?? ""),
        r.seconds,
        r.costUsd?.toFixed(4) ?? "",
      ]),
    );
    const cell = (v: unknown) => {
      const t = String(v);
      // A leading =, +, - or @ would run as a formula in a spreadsheet.
      return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
    };
    const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "calorie-test.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const pct = (v: number | null) => (v === null ? "–" : `${v}%`);

  return (
    <>
      <Panel title="Test meals">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-bold text-brand">
            Add meal photos
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={Boolean(busy)}
              className="mt-1 block text-xs"
              onChange={(e) => {
                if (e.target.files) void addPhotos(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <ABtn
            type="button"
            disabled={Boolean(busy)}
            onClick={() =>
              setMeals((s) => [
                ...s,
                {
                  id: crypto.randomUUID(),
                  name: `Described meal ${s.filter((m) => !m.preview).length + 1}`,
                  note: "",
                  actual: { calories: "", protein: "", carbs: "", fat: "" },
                },
              ])
            }
          >
            Add a meal without a photo
          </ABtn>
          <label className="text-xs font-bold text-brand">
            Effort
            <select
              value={effort}
              onChange={(e) => setEffort(e.target.value)}
              className={`${aInput} mt-1`}
            >
              <option value="high">High (best, slower)</option>
              <option value="medium">Medium</option>
              <option value="low">Low (fastest)</option>
            </select>
          </label>
          <ABtn
            variant="primary"
            type="button"
            disabled={Boolean(busy) || waiting.length === 0}
            onClick={() => void run()}
          >
            Run test ({waiting.length})
          </ABtn>
          <ABtn
            type="button"
            disabled={Boolean(busy)}
            onClick={() =>
              setMeals((s) => s.map((m) => (m.image ? { ...m, runs: undefined } : m)))
            }
          >
            Test these photos again
          </ABtn>
          <ABtn type="button" disabled={!summary.length} onClick={download}>
            Download results
          </ABtn>
          <ABtn
            variant="danger"
            type="button"
            disabled={Boolean(busy) || !meals.length}
            onClick={() => {
              if (window.confirm("Remove all test meals and results?")) setMeals([]);
            }}
          >
            Clear all
          </ABtn>
        </div>
        {busy ? (
          <p role="status" className="mt-2 text-sm font-bold text-brand">
            {busy}
          </p>
        ) : null}
        {problem ? <Flash bad>{problem}</Flash> : null}
      </Panel>

      {summary.map((s) => (
        <Panel key={s.model} title={NAMES[s.model] ?? s.model}>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {KEYS.map((k) => (
              <Tile key={k} value={pct(s[k])} label={`${LABELS[k]} accuracy`} />
            ))}
          </div>
          <p className="mt-2 text-sm">
            {s.calories === null
              ? "Type the real numbers to score this model."
              : `${s.calories >= BAR ? "Meets" : "Below"} the ${BAR}% bar on calories across ${s.scored} meal${s.scored === 1 ? "" : "s"}; ${pct(s.caloriesWithin15)} of meals within 15%.`}
            {s.scored > 0 && s.scored < 20 ? " Too few meals to decide yet." : ""}
          </p>
          <p className="text-xs text-muted">
            {s.meals} answered, {s.failed} failed
            {s.seconds === null ? "" : ` · ${s.seconds.toFixed(1)} s each`}
            {s.cost === null ? "" : ` · US$${s.cost.toFixed(4)} each`}
          </p>
        </Panel>
      ))}

      {meals.map((m) => (
        <Panel key={m.id} title={m.name}>
          <div className="flex flex-wrap gap-3">
            {m.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={m.preview}
                alt={m.name}
                className="size-32 rounded-xl object-cover"
              />
            ) : null}
            <div className="min-w-60 flex-1">
              <label className="block text-xs font-bold text-brand">
                Note sent with the photo (optional)
                <input
                  value={m.note}
                  maxLength={500}
                  onChange={(e) => update(m.id, { note: e.target.value })}
                  className={`${aInput} mt-1`}
                />
              </label>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {KEYS.map((k) => (
                  <label key={k} className="text-xs font-bold text-brand">
                    Real {LABELS[k].toLowerCase()}
                    <input
                      inputMode="decimal"
                      value={m.actual[k]}
                      onChange={(e) =>
                        update(m.id, {
                          actual: {
                            ...m.actual,
                            [k]: e.target.value.replace(/[^0-9.]/g, ""),
                          },
                        })
                      }
                      className={`${aInput} mt-1`}
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => setMeals((s) => s.filter((x) => x.id !== m.id))}
                className="mt-2 text-xs font-bold text-danger"
              >
                Remove
              </button>
            </div>
          </div>
          {m.error ? <Flash bad>{m.error}</Flash> : null}
          {m.runs ? (
            <Table
              head={["Model", ...KEYS.map((k) => LABELS[k]), "What it saw", "Time, cost"]}
            >
              {m.runs.map((r) => (
                <tr key={r.model}>
                  <td className={`${td} font-bold`}>{NAMES[r.model] ?? r.model}</td>
                  {KEYS.map((k) => {
                    const score = r.totals
                      ? accuracyPct(r.totals[k], Number(m.actual[k]))
                      : null;
                    return (
                      <td key={k} className={td}>
                        {r.totals ? r.totals[k] : "–"}
                        {score === null ? null : (
                          <span className="block text-[11px] text-muted">{score}%</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={`${td} text-xs`}>
                    {r.ok
                      ? r.items
                          .map((i) => `${i.name}${i.grams ? ` ${i.grams} g` : ""}`)
                          .join(", ")
                      : r.problem}
                    {r.notes.length ? (
                      <span className="block text-muted">{r.notes.join(" ")}</span>
                    ) : null}
                    {r.served && r.served !== r.model ? (
                      <span className="block text-danger">Answered by {r.served}</span>
                    ) : null}
                  </td>
                  <td className={`${td} text-xs`}>
                    {r.seconds} s
                    {r.costUsd === null ? null : (
                      <span className="block">US${r.costUsd.toFixed(4)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          ) : null}
        </Panel>
      ))}
    </>
  );
}
