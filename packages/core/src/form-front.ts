import type { CheckLevel, FormFrame, FormPoint } from "./form-check";

/**
 * The squat filmed from the front: the one thing a side view cannot see is whether the knees
 * cave in. Compares how far apart the knees are with how far apart the ankles are, in the
 * lowest part of each rep. First measured on one person's demonstration (2026-12-24): good
 * reps 1.1 to 1.2, knees caving in on purpose 0.5 to 0.6. No other angle is judged from here.
 */
export interface FrontRep {
  n: number;
  start: number;
  bottom: number;
  end: number;
  /** Knee width divided by ankle width at the bottom (1 = knees right over the feet). */
  width: number;
  level: Exclude<CheckLevel, "note">;
}
export interface FrontCheck {
  reps: FrontRep[];
  /** The worst rep decides: one caving rep is worth telling her about. */
  level: FrontRep["level"];
  title: string;
  cue: string;
}

/** Hips must come down by this share of her leg length before it counts as a squat. */
const MIN_DROP = 0.2;
const KNEES_OK = 0.9;
const KNEES_NEAR = 0.75;

const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

const SAY: Record<FrontRep["level"], { title: string; cue: string }> = {
  good: {
    title: "Your knees stay over your feet",
    cue: "Lovely. Now film the same squat from the side, so we can check your depth and chest.",
  },
  borderline: {
    title: "Your knees drift in a little",
    cue: "Push the floor apart with your feet, and send your knees out over your toes.",
  },
  fix: {
    title: "Your knees cave in",
    cue: "Go a little less deep and slower, and push your knees out over your toes the whole way down and up.",
  },
};

export function checkFrontSquat(frames: FormFrame[], aspect: number): FrontCheck | null {
  const rows = frames.flatMap(({ t, p }) => {
    if (!p) return [];
    const d = (i: number, j: number) =>
      Math.hypot((p[i]!.x - p[j]!.x) * aspect, p[i]!.y - p[j]!.y);
    const y = (q: FormPoint[], i: number) => (q[i]!.y + q[i + 1]!.y) / 2;
    return [
      {
        t,
        hips: y(p, 27) - y(p, 23),
        leg: (d(23, 25) + d(25, 27) + d(24, 26) + d(26, 28)) / 2,
        // Signed, so knees that cross each other count as very narrow and not as wide.
        knees: (p[25]!.x - p[26]!.x) * Math.sign(p[27]!.x - p[28]!.x) * aspect,
        ankles: Math.abs(p[27]!.x - p[28]!.x) * aspect,
      },
    ];
  });
  if (rows.length < 6) return null;
  const leg = [...rows].sort((a, b) => a.leg - b.leg)[Math.floor(rows.length * 0.9)]!.leg;
  if (leg < 0.05) return null;
  const raw = rows.map((r) => r.hips / leg);
  const height = raw.map((_, i) => mid(raw.slice(Math.max(0, i - 2), i + 3)));
  const tall = [...height].sort((a, b) => a - b)[Math.floor(height.length * 0.9)]!;
  const drop = height.map((h) => tall - h);

  const reps: FrontRep[] = [];
  for (let i = 0; i < drop.length; i++) {
    if (drop[i]! < MIN_DROP / 2) continue;
    let j = i;
    while (j < drop.length && drop[j]! >= MIN_DROP / 2) j++;
    if (j >= drop.length) break; // never came back up
    const deepest = Math.max(...drop.slice(i, j));
    // Started standing, went low enough, and the feet are apart enough to compare with.
    if (i > 0 && deepest >= MIN_DROP) {
      const low = rows.slice(i, j).filter((_, k) => drop[i + k]! >= 0.85 * deepest);
      const feet = mid(low.map((r) => r.ankles));
      if (feet > 0.12 * leg) {
        const width = Math.round((100 * mid(low.map((r) => r.knees))) / feet) / 100;
        reps.push({
          n: reps.length + 1,
          start: rows[i]!.t,
          bottom: rows[i + drop.slice(i, j).indexOf(deepest)]!.t,
          end: rows[j]!.t,
          width,
          level: width >= KNEES_OK ? "good" : width >= KNEES_NEAR ? "borderline" : "fix",
        });
      }
    }
    i = j;
  }
  if (!reps.length) return null;
  const level = reps.some((r) => r.level === "fix")
    ? "fix"
    : reps.some((r) => r.level === "borderline")
      ? "borderline"
      : "good";
  return { reps, level, ...SAY[level] };
}
