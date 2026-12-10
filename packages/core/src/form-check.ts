/**
 * Form check ("Move like Chanveer"), prototype: turns body points found on the phone
 * (MediaPipe Pose, 33 points per frame) into per-rep measurements, scores and a comparison
 * with the coach's own reps from a lesson video. Pure and tested; no video ever reaches here.
 *
 * Side view only. Angles come from a single camera, so they are estimates, not lab numbers.
 */

/**
 * One body point. x and y go from 0 to 1 across the video frame; v is how sure the model is
 * (0 to 1). w, when present, is the same point in 3D in metres around the hips (MediaPipe
 * "world" points: x right, y down, z away from the camera), which does not depend on where
 * the phone stands.
 */
export interface FormPoint {
  x: number;
  y: number;
  v: number;
  w?: [number, number, number];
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
      "Phone on the floor or a chair, side-on to you (a little to the front is fine), about 2-3 metres away. Your whole body in the frame, head to feet, with some space above and below. Stand still for a second, then do 3 to 5 squats at your normal speed.",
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
type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Angle between two directions, degrees. */
function between(a: V3, b: V3): number {
  const m = len(a) * len(b);
  if (!m) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / m))) * 180) / Math.PI;
}

/** Angle at b (degrees) between a-b and c-b. */
export function jointAngle(a: Pt, b: Pt, c: Pt): number {
  return between([a.x - b.x, a.y - b.y, 0], [c.x - b.x, c.y - b.y, 0]);
}
/** How far the line from `top` to `bottom` leans away from vertical (degrees, 0 = upright). */
export function fromVertical(top: Pt, bottom: Pt): number {
  return (
    (Math.atan2(Math.abs(top.x - bottom.x), Math.abs(bottom.y - top.y)) * 180) / Math.PI
  );
}

/** Measurements for one frame (both legs combined). */
export interface FrameMeasure {
  t: number;
  knee: number; // hip-knee-ankle angle, 180 = straight leg
  hip: number; // shoulder-hip-knee angle
  torso: number; // torso lean from vertical
  shin: number; // shin lean from vertical
  /** Thigh angle from level: 0 = thigh parallel to the floor, positive = hip above the knee. */
  thigh: number;
  /** Heel height above where it was when standing, as a share of shin length (0 = flat). */
  heelLift: number;
  conf: number; // average certainty of the points used
}

/** How the measuring was done, shown on the "how we measured" panel. */
export interface MeasureInfo {
  /** "3d" = the model's 3D body points (works at any camera angle); "2d" = the flat picture. */
  mode: "3d" | "2d";
  /** How far the camera's "up" was from her standing posture, degrees (tilted phone). */
  tilt: number;
  /** Frames where at least one leg was clearly seen. */
  used: number;
}

const KEYS = ["shoulder", "hip", "knee", "ankle", "heel", "toe"] as const;
type Key = (typeof KEYS)[number];

/** The points of one leg (and that side's shoulder) in the chosen space, or null if unsure. */
function legPoints(
  f: FormFrame,
  side: Side,
  mode: "3d" | "2d",
  aspect: number,
): { pt: Record<Key, V3 | null>; conf: number } | null {
  if (!f.p) return null;
  const pt = {} as Record<Key, V3 | null>;
  for (const k of KEYS) {
    const q = f.p[P[k][side]];
    if (!q) pt[k] = null;
    else if (mode === "3d") pt[k] = q.w ?? null;
    else pt[k] = [q.x * aspect, q.y, 0];
  }
  if (!pt.shoulder || !pt.hip || !pt.knee || !pt.ankle) return null;
  const conf =
    (["shoulder", "hip", "knee", "ankle"] as const).reduce(
      (s, k) => s + (f.p![P[k][side]]?.v ?? 0),
      0,
    ) / 4;
  return { pt, conf };
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function percentile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]!;
}

/**
 * Turns the frames into angles. Both legs are measured and combined (weighted by how sure the
 * model is), so the left/right mix-ups MediaPipe makes from the side do not cause jumps. When
 * the 3D points are there they are used, so a phone a little to the front still gives true
 * angles; "up" is taken from her standing posture, so a tilted phone does not skew the lean.
 */
export function measureFrames(
  frames: FormFrame[],
  aspect: number, // video width / height
  _side?: Side,
  minConf = 0.5,
  info?: MeasureInfo,
): FrameMeasure[] {
  const body = frames.filter((f) => f.p);
  const with3d = body.filter((f) => f.p!.some((q) => q.w)).length;
  const mode: "3d" | "2d" = body.length && with3d / body.length >= 0.6 ? "3d" : "2d";

  // Pass 1: knee angles (they do not need "up") and the legs we trust.
  type Leg = { pt: Record<Key, V3 | null>; conf: number; knee: number };
  const rows: { t: number; legs: Leg[] }[] = [];
  for (const f of frames) {
    const legs: Leg[] = [];
    for (const side of [0, 1] as Side[]) {
      const l = legPoints(f, side, mode, aspect);
      if (!l || l.conf < minConf) continue;
      legs.push({
        ...l,
        knee: between(sub(l.pt.hip!, l.pt.knee!), sub(l.pt.ankle!, l.pt.knee!)),
      });
    }
    if (legs.length) rows.push({ t: f.t, legs });
  }
  if (!rows.length) return [];
  const wavg = (legs: Leg[], fn: (l: Leg) => number) => {
    let s = 0;
    let w = 0;
    for (const l of legs) {
      const k = l.conf * l.conf;
      s += fn(l) * k;
      w += k;
    }
    return s / (w || 1);
  };
  const kneeAll = rows.map((r) => wavg(r.legs, (l) => l.knee));
  const standLine = percentile(kneeAll, 0.9) - 6;
  const standing = rows.filter((_, i) => kneeAll[i]! >= standLine);

  // "Up": from the ankles to the shoulders while standing tall, within 20 degrees of the
  // camera's own up (beyond that we trust the camera, not the posture).
  const camUp: V3 = [0, -1, 0];
  let up = camUp;
  if (standing.length) {
    const acc: V3 = [0, 0, 0];
    for (const r of standing)
      for (const l of r.legs) {
        const d = norm(sub(l.pt.shoulder!, l.pt.ankle!));
        acc[0] += d[0] * l.conf;
        acc[1] += d[1] * l.conf;
        acc[2] += d[2] * l.conf;
      }
    const cand = norm(acc);
    if (between(cand, camUp) <= 20) up = cand;
  }

  // Pass 2: everything else.
  const raw = rows.map((r) => {
    const per = (fn: (l: Leg) => number) => wavg(r.legs, fn);
    return {
      t: r.t,
      knee: per((l) => l.knee),
      hip: per((l) =>
        between(sub(l.pt.shoulder!, l.pt.hip!), sub(l.pt.knee!, l.pt.hip!)),
      ),
      torso: per((l) => between(sub(l.pt.shoulder!, l.pt.hip!), up)),
      shin: per((l) => between(sub(l.pt.knee!, l.pt.ankle!), up)),
      thigh: per((l) => 90 - between(sub(l.pt.hip!, l.pt.knee!), up)),
      heel: per((l) =>
        l.pt.heel && l.pt.toe
          ? dot(sub(l.pt.heel, l.pt.toe), up) / (len(sub(l.pt.knee!, l.pt.ankle!)) || 1)
          : 0,
      ),
      conf: Math.max(...r.legs.map((l) => l.conf)),
    };
  });
  const heelBase = median(
    raw.filter((_, i) => kneeAll[i]! >= standLine).map((x) => x.heel),
  );
  if (info) {
    info.mode = mode;
    info.tilt = round(between(up, camUp));
    info.used = rows.length;
  }
  return raw.map((x) => ({
    t: x.t,
    knee: x.knee,
    hip: x.hip,
    torso: x.torso,
    shin: x.shin,
    thigh: x.thigh,
    heelLift: Math.max(0, x.heel - heelBase),
    conf: x.conf,
  }));
}

/**
 * Removes single-frame glitches (a point that jumps far from its neighbours) without
 * flattening real movement: a value is replaced by the local median only when it is more than
 * 3 typical deviations away (Hampel filter).
 */
export function despike(values: number[], window = 7, floor = 2): number[] {
  const half = window >> 1;
  return values.map((v, i) => {
    const win = values.slice(Math.max(0, i - half), i + half + 1);
    const med = median(win);
    const mad = Math.max(floor, median(win.map((x) => Math.abs(x - med))) * 1.4826);
    return Math.abs(v - med) > 3 * mad ? med : v;
  });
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

/** The angle series after glitch removal and light smoothing (what the reps are read from). */
export function cleanSeries(m: FrameMeasure[]) {
  const clean = (k: keyof FrameMeasure, w: number) =>
    smooth(despike(m.map((x) => x[k] as number)), w);
  return {
    knee: clean("knee", 5),
    // Lighter smoothing for the bottom position, so a quick turnaround is not flattened.
    thigh: clean("thigh", 3),
    torso: clean("torso", 3),
    shin: clean("shin", 3),
  };
}

/**
 * Splits the knee angle into reps: standing, down at least 30 degrees, back up. The start
 * and end of each rep are where she really begins to move (within 8% of the way from standing
 * to her lowest point), so the lowering and standing-up times match what a coach would time.
 */
export function findReps(m: FrameMeasure[]): RepMeasure[] {
  if (m.length < 6) return [];
  const { knee, thigh, torso, shin } = cleanSeries(m);
  const top = percentile(knee, 0.9);
  const enter = top - 15;
  const reps: RepMeasure[] = [];
  let prevEnd = 0;
  let i = 0;
  while (i < knee.length) {
    while (i < knee.length && knee[i]! >= enter) i++;
    if (i >= knee.length) break;
    let lo = i;
    let j = i;
    while (j < knee.length && knee[j]! < enter) {
      if (knee[j]! < knee[lo]!) lo = j;
      j++;
    }
    if (j >= knee.length) break; // never came back up
    // standing before and after this dip
    let peakS = prevEnd;
    for (let q = prevEnd; q < i; q++) if (knee[q]! > knee[peakS]!) peakS = q;
    let next = j;
    while (next < knee.length && knee[next]! >= enter) next++;
    let peakE = j;
    for (let q = j; q < next; q++) if (knee[q]! > knee[peakE]!) peakE = q;
    const amp = knee[peakS]! - knee[lo]!;
    if (amp >= 30) {
      let start = lo;
      while (start > peakS && knee[start]! < knee[peakS]! - 0.08 * amp) start--;
      let end = lo;
      const ampE = knee[peakE]! - knee[lo]!;
      while (end < peakE && knee[end]! < knee[peakE]! - 0.08 * ampE) end++;
      let heel = 0;
      for (let q = start; q <= end; q++) heel = Math.max(heel, m[q]!.heelLift);
      reps.push({
        n: reps.length + 1,
        start: m[start]!.t,
        bottom: m[lo]!.t,
        end: m[end]!.t,
        kneeMin: round(knee[lo]!),
        thighBottom: round(Math.min(...thigh.slice(Math.max(start, lo - 2), lo + 3))),
        torsoBottom: round(torso[lo]!),
        shinBottom: round(shin[lo]!),
        kneeTop: round(knee[peakS]!),
        downSec: round(m[lo]!.t - m[start]!.t, 2),
        upSec: round(m[end]!.t - m[lo]!.t, 2),
        heelLiftMax: round(heel, 3),
      });
      prevEnd = end;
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

/** The leg the camera sees best in one frame. */
function bestSide(f: FormFrame): Side {
  if (!f.p) return 0;
  const c = (side: Side) =>
    (["hip", "knee", "ankle"] as const).reduce(
      (s, k) => s + (f.p![P[k][side]]?.v ?? 0),
      0,
    );
  return c(1) > c(0) ? 1 : 0;
}

/** Everything the screen and the AI report need, from the raw frames. */
export function analyzeSquat(frames: FormFrame[], aspect: number) {
  const info: MeasureInfo = { mode: "2d", tilt: 0, used: 0 };
  const measures = measureFrames(frames, aspect, undefined, 0.5, info);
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
  const bottomFrame = deepest ? frameAt(frames, deepest.bottom) : null;
  const pose = bottomFrame ? stickPose(bottomFrame, aspect, bestSide(bottomFrame)) : null;
  const first = reps[0];
  const last = reps[reps.length - 1];
  const series = cleanSeries(measures);
  return {
    side: "both" as const,
    framesAnalysed: frames.length,
    framesWithBody: found,
    measure: info,
    /** The cleaned angles over time, for the "how we measured" chart. */
    trace: measures.map((x, i) => ({
      t: x.t,
      knee: round(series.knee[i]!),
      thigh: round(series.thigh[i]!),
      torso: round(series.torso[i]!),
    })),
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
