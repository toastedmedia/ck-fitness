/**
 * Form check ("Move like Chanveer"), prototype: turns body points found on the phone
 * (MediaPipe Pose, 33 points per frame) into per-rep measurements, scores and a comparison
 * with the coach's own reps from a lesson video. Pure and tested; no video ever reaches here.
 *
 * Side view only. Angles come from a single camera, so they are estimates, not lab numbers.
 */

/** One body point: x and y from 0 to 1 across the video frame, v = how sure the model is (0 to 1). */
export interface FormPoint {
  x: number;
  y: number;
  v: number;
}
/** One analysed video frame: time in seconds and the 33 points, or null when no body was found. */
export interface FormFrame {
  t: number;
  p: FormPoint[] | null;
}

export type FormExercise = "squat";
export const FORM_EXERCISES: Record<FormExercise, { name: string; setup: string }> = {
  squat: {
    name: "Bodyweight squat",
    setup:
      "Phone on the floor or a chair, side-on to you, about 2-3 metres away. Your whole body in the frame, head to feet. Do 3 to 5 squats at your normal speed.",
  },
};

/* MediaPipe Pose point numbers. */
const P = {
  shoulder: [11, 12],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
  heel: [29, 30],
  toe: [31, 32],
} as const;

type Side = 0 | 1; // 0 = left, 1 = right

/** The side facing the camera: the one whose points the model is surer about. */
export function pickSide(frames: FormFrame[]): Side {
  let left = 0;
  let right = 0;
  for (const f of frames) {
    if (!f.p) continue;
    for (const k of ["shoulder", "hip", "knee", "ankle"] as const) {
      left += f.p[P[k][0]]?.v ?? 0;
      right += f.p[P[k][1]]?.v ?? 0;
    }
  }
  return right > left ? 1 : 0;
}

interface Pt {
  x: number;
  y: number;
}
/** Angle at b (degrees) between a-b and c-b. */
export function jointAngle(a: Pt, b: Pt, c: Pt): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const dot = v1.x * v2.x + v1.y * v2.y;
  const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  if (!m) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, dot / m))) * 180) / Math.PI;
}
/** How far the line from `top` to `bottom` leans away from vertical (degrees, 0 = upright). */
export function fromVertical(top: Pt, bottom: Pt): number {
  return (
    (Math.atan2(Math.abs(top.x - bottom.x), Math.abs(bottom.y - top.y)) * 180) / Math.PI
  );
}

/** Measurements for one frame, in pixels-corrected space (x scaled by the video's width/height). */
export interface FrameMeasure {
  t: number;
  knee: number; // hip-knee-ankle angle, 180 = straight leg
  hip: number; // shoulder-hip-knee angle
  torso: number; // torso lean from vertical
  shin: number; // shin lean from vertical
  /** Thigh angle from level: 0 = thigh parallel to the floor, positive = hip above the knee. */
  thigh: number;
  /** Heel height above the toe, as a share of shin length (0 = flat foot). */
  heelLift: number;
  conf: number; // average certainty of the points used
}

export function measureFrames(
  frames: FormFrame[],
  aspect: number, // video width / height
  side: Side = pickSide(frames),
  minConf = 0.5,
): FrameMeasure[] {
  const out: FrameMeasure[] = [];
  for (const f of frames) {
    if (!f.p) continue;
    const g = (k: keyof typeof P) => {
      const q = f.p![P[k][side]];
      return q ? { x: q.x * aspect, y: q.y, v: q.v } : null;
    };
    const s = g("shoulder");
    const h = g("hip");
    const k = g("knee");
    const a = g("ankle");
    const he = g("heel");
    const to = g("toe");
    if (!s || !h || !k || !a) continue;
    const conf = (s.v + h.v + k.v + a.v) / 4;
    if (conf < minConf) continue;
    const shinLen = Math.hypot(k.x - a.x, k.y - a.y) || 1;
    const thighRise = k.y - h.y; // positive when the hip is higher (smaller y) than the knee
    const thighRun = Math.abs(k.x - h.x) || 1e-6;
    out.push({
      t: f.t,
      knee: jointAngle(h, k, a),
      hip: jointAngle(s, h, k),
      torso: fromVertical(s, h),
      shin: fromVertical(k, a),
      thigh: (Math.atan2(thighRise, thighRun) * 180) / Math.PI,
      heelLift: he && to ? Math.max(0, (to.y - he.y) / shinLen) : 0,
      conf,
    });
  }
  return out;
}

/** Centred moving average of one field, to calm the frame-to-frame jitter of the model. */
export function smooth(values: number[], window = 5): number[] {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = i - half; j <= i + half; j++)
      if (j >= 0 && j < values.length) {
        sum += values[j]!;
        n++;
      }
    return sum / n;
  });
}

export interface RepMeasure {
  n: number;
  start: number;
  bottom: number;
  end: number;
  /** Smallest knee angle. */
  kneeMin: number;
  /** Thigh angle at the bottom (0 = parallel, positive = above parallel). */
  thighBottom: number;
  torsoBottom: number;
  shinBottom: number;
  /** Knee angle at the top before the rep (straight leg ~ 175). */
  kneeTop: number;
  downSec: number;
  upSec: number;
  heelLiftMax: number;
}

/**
 * Splits the smoothed knee angle into reps: standing (near her straightest), down at least 35
 * degrees, back up. Works for any speed; ignores half-moves and wobbles.
 */
export function findReps(m: FrameMeasure[]): RepMeasure[] {
  if (m.length < 6) return [];
  const knee = smooth(m.map((x) => x.knee));
  // A lighter smoothing for the bottom position, so a quick turnaround is not flattened.
  const thigh = smooth(
    m.map((x) => x.thigh),
    3,
  );
  const torso = smooth(
    m.map((x) => x.torso),
    3,
  );
  const shin = smooth(
    m.map((x) => x.shin),
    3,
  );
  const top = Math.max(...knee);
  const upLine = Math.min(top - 12, 165);
  const reps: RepMeasure[] = [];
  let i = 0;
  while (i < knee.length) {
    // wait until she is standing
    while (i < knee.length && knee[i]! < upLine) i++;
    // last standing frame before going down
    while (i < knee.length - 1 && knee[i + 1]! >= upLine) i++;
    const start = i;
    let lo = i;
    let j = i + 1;
    while (j < knee.length && knee[j]! < upLine) {
      if (knee[j]! < knee[lo]!) lo = j;
      j++;
    }
    if (j >= knee.length) break; // never came back up
    if (knee[start]! - knee[lo]! >= 35) {
      let heel = 0;
      for (let q = start; q <= j; q++) heel = Math.max(heel, m[q]!.heelLift);
      reps.push({
        n: reps.length + 1,
        start: m[start]!.t,
        bottom: m[lo]!.t,
        end: m[j]!.t,
        kneeMin: round(knee[lo]!),
        thighBottom: round(thigh[lo]!),
        torsoBottom: round(torso[lo]!),
        shinBottom: round(shin[lo]!),
        kneeTop: round(Math.max(...knee.slice(Math.max(0, start - 6), start + 1))),
        downSec: round(m[lo]!.t - m[start]!.t, 2),
        upSec: round(m[j]!.t - m[lo]!.t, 2),
        heelLiftMax: round(heel, 3),
      });
    }
    i = j;
  }
  return reps;
}

const round = (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d;

export type CheckLevel = "good" | "borderline" | "fix" | "note";
export interface RepCheck {
  key: "depth" | "torso" | "lowering" | "heels" | "lockout";
  label: string;
  level: CheckLevel;
  value: string;
  aim: string;
}

/**
 * The squat rules (bodyweight, general fitness, side view). Chosen to be kind: "borderline"
 * before "fix", and depth judged against parallel, not against powerlifting rules.
 */
export function squatChecks(r: RepMeasure): RepCheck[] {
  const lean = r.torsoBottom - r.shinBottom;
  return [
    {
      key: "depth",
      label: "Depth",
      level: r.thighBottom <= 15 ? "good" : r.thighBottom <= 35 ? "borderline" : "fix",
      value:
        r.thighBottom <= 0
          ? "thighs at or below parallel"
          : `thighs ${r.thighBottom}° above parallel`,
      aim: "thighs close to parallel with the floor",
    },
    {
      key: "torso",
      label: "Chest up",
      level:
        lean <= 20 && r.torsoBottom <= 50 ? "good" : lean <= 30 ? "borderline" : "fix",
      value: `torso ${r.torsoBottom}° forward, shins ${r.shinBottom}°`,
      aim: "torso leaning about as much as the shins",
    },
    {
      key: "lowering",
      label: "Lowering speed",
      level: r.downSec >= 1.5 ? "good" : r.downSec >= 1 ? "borderline" : "fix",
      value: `${r.downSec} s down`,
      aim: "about 2 seconds down",
    },
    {
      key: "heels",
      label: "Heels down",
      level:
        r.heelLiftMax <= 0.08 ? "good" : r.heelLiftMax <= 0.15 ? "borderline" : "fix",
      value: r.heelLiftMax <= 0.08 ? "heels stayed down" : "heels lifted",
      aim: "whole foot on the floor",
    },
    {
      key: "lockout",
      label: "Stand tall",
      level: r.kneeTop >= 165 ? "good" : r.kneeTop >= 155 ? "borderline" : "note",
      value: `knee ${r.kneeTop}° at the top`,
      aim: "legs straight between reps",
    },
  ];
}

const PENALTY: Record<CheckLevel, number> = { good: 0, note: 2, borderline: 6, fix: 15 };
/** 0-100 for one rep. */
export function repScore(checks: RepCheck[]): number {
  return Math.max(0, 100 - checks.reduce((s, c) => s + PENALTY[c.level], 0));
}

/** The coach's reference, saved once from her lesson video. */
export interface FormReference {
  exercise: FormExercise;
  lessonId: string;
  lessonTitle: string;
  start: number;
  end: number;
  savedAt: string;
  reps: number;
  thighBottom: number;
  torsoBottom: number;
  shinBottom: number;
  downSec: number;
  upSec: number;
  /** Her bottom position, for the side-by-side stick figure. */
  pose: StickPose | null;
}

export interface MatchItem {
  label: string;
  hers: string;
  coach: string;
  diff: string;
  close: boolean;
}
export interface FormMatch {
  percent: number;
  items: MatchItem[];
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Averages of her reps, in the same shape as the reference. */
export function summarizeReps(reps: RepMeasure[]) {
  return {
    reps: reps.length,
    thighBottom: round(avg(reps.map((r) => r.thighBottom))),
    torsoBottom: round(avg(reps.map((r) => r.torsoBottom))),
    shinBottom: round(avg(reps.map((r) => r.shinBottom))),
    downSec: round(avg(reps.map((r) => r.downSec)), 2),
    upSec: round(avg(reps.map((r) => r.upSec)), 2),
  };
}

/**
 * "Move like Chanveer": how close her average rep is to the coach's. Each part loses points
 * the further it is from the coach (depth and chest matter most), floored at 0.
 */
export function compareToReference(
  reps: RepMeasure[],
  ref: Pick<FormReference, "thighBottom" | "torsoBottom" | "downSec" | "upSec">,
): FormMatch {
  const s = summarizeReps(reps);
  const parts = [
    {
      label: "Depth (thigh angle)",
      hers: `${s.thighBottom}°`,
      coach: `${ref.thighBottom}°`,
      gap: s.thighBottom - ref.thighBottom,
      unit: "°",
      tol: 10,
      weight: 0.35,
      span: 45,
      word: (g: number) => (g > 0 ? "higher" : "lower"),
    },
    {
      label: "Torso lean",
      hers: `${s.torsoBottom}°`,
      coach: `${ref.torsoBottom}°`,
      gap: s.torsoBottom - ref.torsoBottom,
      unit: "°",
      tol: 8,
      weight: 0.3,
      span: 35,
      word: (g: number) => (g > 0 ? "more forward" : "more upright"),
    },
    {
      label: "Lowering time",
      hers: `${s.downSec} s`,
      coach: `${ref.downSec} s`,
      gap: s.downSec - ref.downSec,
      unit: " s",
      tol: 0.4,
      weight: 0.2,
      span: 2,
      word: (g: number) => (g > 0 ? "slower" : "faster"),
    },
    {
      label: "Standing up time",
      hers: `${s.upSec} s`,
      coach: `${ref.upSec} s`,
      gap: s.upSec - ref.upSec,
      unit: " s",
      tol: 0.4,
      weight: 0.15,
      span: 2,
      word: (g: number) => (g > 0 ? "slower" : "faster"),
    },
  ];
  let percent = 0;
  const items: MatchItem[] = parts.map((p) => {
    const off = Math.max(0, Math.abs(p.gap) - p.tol);
    percent += p.weight * Math.max(0, 1 - off / p.span);
    const close = Math.abs(p.gap) <= p.tol;
    const g = round(Math.abs(p.gap), p.unit === " s" ? 1 : 0);
    return {
      label: p.label,
      hers: p.hers,
      coach: p.coach,
      close,
      diff: close ? "same as the coach" : `${g}${p.unit} ${p.word(p.gap)}`,
    };
  });
  return { percent: Math.round(percent * 100), items };
}

/** A stick figure in a small box: side-on, facing right, scaled so the leg is 1 unit long. */
export interface StickPose {
  shoulder: Pt;
  hip: Pt;
  knee: Pt;
  ankle: Pt;
  toe: Pt;
}

export function stickPose(
  frame: FormFrame,
  aspect: number,
  side: Side,
): StickPose | null {
  if (!frame.p) return null;
  const g = (k: keyof typeof P) => {
    const q = frame.p![P[k][side]];
    return q ? { x: q.x * aspect, y: q.y } : null;
  };
  const s = g("shoulder");
  const h = g("hip");
  const k = g("knee");
  const a = g("ankle");
  const t = g("toe");
  if (!s || !h || !k || !a || !t) return null;
  const leg = Math.hypot(h.x - k.x, h.y - k.y) + Math.hypot(k.x - a.x, k.y - a.y) || 1;
  const flip = t.x < a.x ? -1 : 1; // make the toes point right
  const n = (q: Pt) => ({
    x: round(((q.x - a.x) * flip) / leg, 3),
    y: round((q.y - a.y) / leg, 3),
  });
  return { shoulder: n(s), hip: n(h), knee: n(k), ankle: n(a), toe: n(t) };
}

/** The frame closest to a given time. */
export function frameAt(frames: FormFrame[], t: number): FormFrame | null {
  let best: FormFrame | null = null;
  for (const f of frames)
    if (f.p && (!best || Math.abs(f.t - t) < Math.abs(best.t - t))) best = f;
  return best;
}

/** Everything the screen and the AI report need, from the raw frames. */
export function analyzeSquat(frames: FormFrame[], aspect: number) {
  const side = pickSide(frames);
  const measures = measureFrames(frames, aspect, side);
  const reps = findReps(measures);
  const scored = reps.map((r) => {
    const checks = squatChecks(r);
    return { ...r, checks, score: repScore(checks) };
  });
  const found = frames.filter((f) => f.p).length;
  // The deepest rep is the one to draw.
  const deepest = reps.length
    ? reps.reduce((a, b) => (b.thighBottom < a.thighBottom ? b : a))
    : null;
  const pose = deepest ? stickPose(frameAt(frames, deepest.bottom)!, aspect, side) : null;
  const first = reps[0];
  const last = reps[reps.length - 1];
  return {
    side: side === 0 ? ("left" as const) : ("right" as const),
    framesAnalysed: frames.length,
    framesWithBody: found,
    reps: scored,
    average: scored.length ? Math.round(avg(scored.map((r) => r.score))) : 0,
    summary: summarizeReps(reps),
    pose,
    /** Did depth or speed slip by the last rep? */
    fatigue:
      first && last && reps.length >= 3
        ? {
            depthDrop: round(last.thighBottom - first.thighBottom),
            upSlower: round(last.upSec - first.upSec, 2),
          }
        : null,
  };
}
export type SquatAnalysis = ReturnType<typeof analyzeSquat>;

/** Testers for this prototype: the same email list format as the Nutrition testers. */
export const FORM_CHECK_SETTING = "form_check_testers";
