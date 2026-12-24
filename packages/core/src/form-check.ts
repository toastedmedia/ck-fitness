/**
 * Form check ("Move like Chanveer"), prototype: turns body points found on the phone
 * (MediaPipe Pose, 33 points per frame) into per-rep measurements, scores and a comparison
 * with the coach's own reps from a lesson video. Pure and tested; no video ever reaches here.
 *
 * Side view only. Angles come from a single camera, so they are estimates, not lab numbers.
 */
import { parseEmails } from "./coach";
import { readMotion, type CoachMotion } from "./form-motion";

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

export type FormExercise = "squat" | "bridge" | "lunge" | "split" | "hinge";
export const FORM_EXERCISE_KEYS: FormExercise[] = [
  "squat",
  "lunge",
  "split",
  "hinge",
  "bridge",
];

const FLOOR =
  "Phone propped up side-on to you, about 2-3 metres away, whole body in the frame from head to feet, good light.";
export interface FormExerciseInfo {
  name: string;
  /** "Check my squat" */
  short: string;
  plural: string;
  setup: string;
  /** What the hardest position is called, and the two halves of a rep. */
  peak: string;
  first: string;
  second: string;
  /** Words to look for in lesson titles when choosing the coach's video. */
  lesson: string[];
}
export const FORM_EXERCISES: Record<FormExercise, FormExerciseInfo> = {
  squat: {
    name: "Squat",
    short: "squat",
    plural: "squats",
    setup: `${FLOOR} Stand tall for a second, then do 3 to 5 squats at your normal speed.`,
    peak: "at the bottom",
    first: "on the way down",
    second: "on the way up",
    lesson: ["squat"],
  },
  bridge: {
    name: "Glute bridge",
    short: "glute bridge",
    plural: "glute bridges",
    setup: `${FLOOR} Lie on your back, knees bent, feet flat. Start with your hips down, then do 3 to 5 bridges with a pause at the top.`,
    peak: "at the top",
    first: "on the way up",
    second: "on the way down",
    lesson: ["bridge"],
  },
  lunge: {
    name: "Lunge",
    short: "reverse lunge",
    plural: "lunges",
    setup: `${FLOOR} Stand tall for a second, then do 3 to 5 reverse lunges. Leave enough room behind you to step back.`,
    peak: "at the bottom",
    first: "on the way down",
    second: "on the way up",
    lesson: ["reverse lunge"],
  },
  split: {
    name: "Split squat",
    short: "split squat",
    plural: "split squats",
    setup: `${FLOOR} Stand with one foot well in front of the other and keep both feet still, then do 3 to 5 split squats.`,
    peak: "at the bottom",
    first: "on the way down",
    second: "on the way up",
    lesson: ["split squat"],
  },
  hinge: {
    name: "Hip hinge",
    short: "hip hinge",
    plural: "hip hinges",
    setup: `${FLOOR} Stand tall for a second, then push your hips back 3 to 5 times with soft knees.`,
    peak: "at the bottom",
    first: "on the way down",
    second: "on the way up",
    lesson: ["hinge", "romanian"],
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
  /** The front leg (its thigh is nearer to level) and the back knee, for lunges. */
  frontThigh: number;
  frontShin: number;
  backKnee: number;
  /** Legs clearly seen in this frame (1 or 2). */
  legs: number;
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
  exercise: FormExercise = "squat",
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
  if (standing.length && exercise !== "bridge") {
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
    const thighOf = (l: Leg) => 90 - between(sub(l.pt.hip!, l.pt.knee!), up);
    const [front, back] = [...r.legs].sort((x, y) => thighOf(x) - thighOf(y));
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
      frontThigh: thighOf(front!),
      frontShin: between(sub(front!.pt.knee!, front!.pt.ankle!), up),
      backKnee: (back ?? front!).knee,
      legs: r.legs.length,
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
    frontThigh: x.frontThigh,
    frontShin: x.frontShin,
    backKnee: x.backKnee,
    legs: x.legs,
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
  /** Hip angle in the hardest position and before the rep (180 = straight). */
  hipPeak: number;
  hipRest: number;
  kneePeak: number;
  /** When she reaches and leaves the hardest position, and how long she stays there. */
  peakFrom: number;
  peakTo: number;
  holdSec: number;
  frontThigh: number;
  frontShin: number;
  /** Both legs clearly seen in the hardest position. */
  bothLegs: boolean;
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
    hip: clean("hip", 5),
    frontThigh: clean("frontThigh", 3),
    frontShin: clean("frontShin", 3),
  };
}

/** Lunges and split squats are judged on the front leg, with the back leg on its own. */
export const onFrontLeg = (ex: FormExercise) => ex === "lunge" || ex === "split";

/** The angle each exercise is counted by (high at rest, low in the hardest position). */
const SIGNAL: Record<FormExercise, { of: "knee" | "hip"; flip: boolean; amp: number }> = {
  squat: { of: "knee", flip: false, amp: 30 },
  lunge: { of: "knee", flip: false, amp: 30 },
  split: { of: "knee", flip: false, amp: 13 },
  hinge: { of: "hip", flip: false, amp: 35 },
  bridge: { of: "hip", flip: true, amp: 25 },
};

/**
 * Splits the knee angle into reps: standing, down at least 30 degrees, back up. The start
 * and end of each rep are where she really begins to move (within 8% of the way from standing
 * to her lowest point), so the lowering and standing-up times match what a coach would time.
 */
export function findReps(
  m: FrameMeasure[],
  exercise: FormExercise = "squat",
): RepMeasure[] {
  if (m.length < 6) return [];
  const c = cleanSeries(m);
  const { thigh, torso, shin } = c;
  const sig = SIGNAL[exercise];
  // From here on "knee" is the counting angle; for the squat it really is the knee.
  const knee = sig.flip ? c[sig.of].map((x) => 360 - x) : c[sig.of];
  const top = percentile(knee, 0.9);
  const enter = top - Math.min(15, sig.amp / 2);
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
    if (amp >= sig.amp) {
      // Walk back from the hardest position to where she began: nearly at rest, or already
      // still for half a second (so shuffling into place is not counted as a slow rep).
      const still = Math.max(3, Math.round(0.5 / Math.max(0.01, m[1]!.t - m[0]!.t)));
      let start = lo;
      while (start > peakS && knee[start]! < knee[peakS]! - 0.08 * amp) {
        if (
          knee[start]! > knee[lo]! + 0.7 * amp &&
          Math.abs(knee[start]! - knee[Math.max(peakS, start - still)]!) < 0.05 * amp
        )
          break;
        start--;
      }
      let end = lo;
      const ampE = knee[peakE]! - knee[lo]!;
      while (end < peakE && knee[end]! < knee[peakE]! - 0.08 * ampE) end++;
      // How long she stays within 8% of the hardest position.
      let from = lo;
      // Nobody takes more than 6 seconds to get there: that was settling into position.
      while (start < lo && m[lo]!.t - m[start]!.t > 6) start++;
      while (from > start && knee[from - 1]! < knee[lo]! + 0.08 * amp) from--;
      let to = lo;
      while (to < end && knee[to + 1]! < knee[lo]! + 0.08 * amp) to++;
      let heel = 0;
      for (let q = start; q <= end; q++) heel = Math.max(heel, m[q]!.heelLift);
      reps.push({
        n: reps.length + 1,
        start: m[start]!.t,
        bottom: m[lo]!.t,
        end: m[end]!.t,
        kneeMin: round(c.knee[lo]!),
        thighBottom: round(Math.min(...thigh.slice(Math.max(start, lo - 2), lo + 3))),
        torsoBottom: round(torso[lo]!),
        shinBottom: round(shin[lo]!),
        kneeTop: round(c.knee[peakS]!),
        downSec: round(m[lo]!.t - m[start]!.t, 2),
        upSec: round(m[end]!.t - m[lo]!.t, 2),
        heelLiftMax: round(heel, 3),
        hipPeak: round(c.hip[lo]!),
        hipRest: round(c.hip[peakS]!),
        kneePeak: round(c.knee[lo]!),
        peakFrom: m[from]!.t,
        peakTo: m[to]!.t,
        holdSec: round(m[to]!.t - m[from]!.t, 2),
        frontThigh: round(
          Math.min(...c.frontThigh.slice(Math.max(start, lo - 2), lo + 3)),
        ),
        frontShin: round(c.frontShin[lo]!),
        bothLegs: m[lo]!.legs > 1,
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
  key:
    | "depth"
    | "torso"
    | "lowering"
    | "heels"
    | "lockout"
    | "height"
    | "feet"
    | "hold"
    | "shins"
    | "knees";
  label: string;
  level: CheckLevel;
  value: string;
  aim: string;
}

/**
 * The squat rules (bodyweight, general fitness, side view). Chosen to be kind: "borderline"
 * before "fix", and depth judged against parallel, not against powerlifting rules. Checked on
 * 13 of Coach Chanveer's own squats (2026-12-22): she lowers in 1.1 to 1.3 seconds, and the
 * tracking alone can make a still heel look up to 0.12 lifted.
 */
export function squatChecks(r: RepMeasure): RepCheck[] {
  const lean = r.torsoBottom - r.shinBottom;
  return [
    {
      key: "depth",
      label: "Depth",
      level: r.thighBottom <= 15 ? "good" : r.thighBottom <= 25 ? "borderline" : "fix",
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
      level: r.downSec >= 1 ? "good" : r.downSec >= 0.7 ? "borderline" : "fix",
      value: `${r.downSec} s down`,
      aim: "1 to 2 seconds down, under control",
    },
    {
      key: "heels",
      label: "Heels down",
      level: r.heelLiftMax <= 0.12 ? "good" : r.heelLiftMax <= 0.2 ? "borderline" : "fix",
      // Loose trousers hide the heel (seen on 2026-12-24), so never promise they stayed down.
      value: r.heelLiftMax <= 0.12 ? "no clear heel lift seen" : "heels lifted",
      aim: "whole foot on the floor",
    },
    {
      key: "lockout",
      label: "Stand tall",
      level: r.kneeTop >= 160 ? "good" : r.kneeTop >= 155 ? "borderline" : "note",
      value: `knee ${r.kneeTop}° at the top`,
      aim: "legs straight between reps",
    },
  ];
}

const grade = (ok: boolean, near: boolean, worst: CheckLevel = "fix"): CheckLevel =>
  ok ? "good" : near ? "borderline" : worst;

/** Glute bridge: hips up in line, feet placed well, a real pause, slow back down. */
export function bridgeChecks(r: RepMeasure): RepCheck[] {
  const up = r.peakFrom - r.start;
  const down = round(r.end - r.peakTo, 1);
  return [
    {
      key: "height",
      label: "Hips up",
      level: grade(r.hipPeak >= 162, r.hipPeak >= 150),
      value: `hips ${r.hipPeak}° open at the top`,
      aim: "a straight line from shoulders to knees",
    },
    {
      key: "feet",
      label: "Foot position",
      level: grade(
        r.kneePeak >= 70 && r.kneePeak <= 110,
        r.kneePeak >= 58 && r.kneePeak <= 125,
      ),
      value: `knee ${r.kneePeak}° at the top`,
      aim: "knees about over the ankles at the top",
    },
    {
      key: "hold",
      label: "Squeeze at the top",
      level: grade(r.holdSec >= 0.8, r.holdSec >= 0.4, "note"),
      value: `${round(r.holdSec, 1)} s pause`,
      aim: "pause for about a second",
    },
    {
      key: "lowering",
      label: "Lowering speed",
      level: grade(down >= 0.9, down >= 0.6),
      value: `${down} s down (${round(up, 1)} s up)`,
      aim: "slower down than up",
    },
  ];
}

/** Reverse lunge, judged on the front leg. */
export function lungeChecks(r: RepMeasure): RepCheck[] {
  return [
    {
      key: "depth",
      label: "Depth",
      level: grade(r.frontThigh <= 20, r.frontThigh <= 40),
      value:
        r.frontThigh <= 3
          ? "front thigh level with the floor"
          : `front thigh ${r.frontThigh}° above level`,
      aim: "front thigh close to level with the floor",
    },
    {
      key: "torso",
      label: "Chest up",
      level: grade(r.torsoBottom <= 30, r.torsoBottom <= 42),
      value: `torso ${r.torsoBottom}° forward`,
      aim: "tall, or leaning only a little forward",
    },
    {
      key: "shins",
      label: "Front shin",
      level: grade(r.frontShin <= 28, r.frontShin <= 40),
      value: `front shin ${r.frontShin}° forward`,
      aim: "front heel down, knee over the foot",
    },
    {
      key: "lowering",
      label: "Lowering speed",
      level: grade(r.downSec >= 0.8, r.downSec >= 0.6),
      value: `${r.downSec} s down`,
      aim: "a slow, steady step back and down",
    },
  ];
}

/** Hip hinge: the hips do the work. One side camera cannot see a rounded back, so we say nothing about it. */
export function hingeChecks(r: RepMeasure): RepCheck[] {
  return [
    {
      key: "depth",
      label: "Hips back",
      level: grade(r.hipPeak <= 115, r.hipPeak <= 135),
      value: `hips folded to ${r.hipPeak}°`,
      aim: "chest well forward, hips pushed back",
    },
    {
      key: "knees",
      label: "Soft knees",
      level: grade(
        r.kneePeak >= 135 && r.kneePeak <= 174,
        r.kneePeak >= 120 && r.kneePeak <= 179,
      ),
      value: `knee ${r.kneePeak}° at the bottom`,
      aim: "a small bend that stays the same (not a squat)",
    },
    {
      key: "shins",
      label: "Shins still",
      level: grade(r.shinBottom <= 14, r.shinBottom <= 22),
      value: `shins ${r.shinBottom}° from upright`,
      aim: "shins nearly upright",
    },
    {
      key: "lowering",
      label: "Lowering speed",
      level: grade(r.downSec >= 1, r.downSec >= 0.7),
      value: `${r.downSec} s down`,
      aim: "1 to 2 seconds down, under control",
    },
    {
      key: "lockout",
      label: "Stand tall",
      level: grade(r.hipRest >= 162, r.hipRest >= 152, "note"),
      value: `hips ${r.hipRest}° open at the top`,
      aim: "finish standing tall",
    },
  ];
}

export function formChecks(r: RepMeasure, exercise: FormExercise): RepCheck[] {
  if (exercise === "bridge") return bridgeChecks(r);
  if (onFrontLeg(exercise)) return lungeChecks(r);
  if (exercise === "hinge") return hingeChecks(r);
  return squatChecks(r);
}

const PENALTY: Record<CheckLevel, number> = { good: 0, note: 2, borderline: 6, fix: 15 };
/** 0-100 for one rep. */
export function repScore(checks: RepCheck[]): number {
  return Math.max(0, 100 - checks.reduce((s, c) => s + PENALTY[c.level], 0));
}

/** The coach's reference reps, read from her own lesson video (numbers only, never video). */
export interface FormReference {
  exercise: FormExercise;
  lessonId: string;
  lessonTitle: string;
  start: number;
  end: number;
  savedAt: string;
  reps: number;
  /** Her whole rep as body angles, one entry per style (for example with and without weights). */
  motions: CoachMotion[];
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
 * Is she filmed from the side? From the front her shoulders are wide apart in the picture
 * (about 0.7 of her torso; from the side 0.1 to 0.4), and none of the angles would be true.
 */
export function filmedFromSide(
  frames: FormFrame[],
  aspect: number,
  ex: FormExercise = "squat",
): boolean {
  const wide: number[] = [];
  for (const { p } of frames) {
    if (!p) continue;
    const d = (i: number, j: number) =>
      Math.hypot((p[i]!.x - p[j]!.x) * aspect, p[i]!.y - p[j]!.y);
    const torso = (d(11, 23) + d(12, 24)) / 2;
    if (torso > 0.02) wide.push(d(11, 12) / torso);
  }
  if (!wide.length) return true;
  wide.sort((a, b) => a - b);
  if (wide[wide.length >> 1]! < 0.55) return true;
  if (!onFrontLeg(ex)) return false;
  // A lunge filmed at an angle is fine as long as the long step can be seen in the picture.
  const st = frames.flatMap((f) => (f.p ? [stance(f.p, aspect)] : []));
  const leg = share(
    st.map((x) => x.leg),
    0.8,
  );
  const feet = share(
    st.map((x) => x.feet),
    0.9,
  );
  return feet > 0.45 * leg;
}

/** Distances one frame gives for telling exercises apart, in leg lengths. */
function stance(p: FormPoint[], aspect: number) {
  const d = (i: number, j: number) =>
    Math.hypot((p[i]!.x - p[j]!.x) * aspect, p[i]!.y - p[j]!.y);
  return {
    leg: Math.max(d(23, 25) + d(25, 27), d(24, 26) + d(26, 28)),
    /** How far one foot is in front of the other. */
    feet: Math.abs(p[27]!.x - p[28]!.x) * aspect,
    /** How much lower one knee is than the other. */
    knees: Math.abs(p[25]!.y - p[26]!.y),
  };
}
const share = (v: number[], x: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * x))]!;

/**
 * Which exercise is she doing? Picking the wrong one would compare her with the wrong movement
 * (Chanveer's own split squat judged as a squat gave 67%), so the video decides:
 * shoulders lower than the knees = bridge; one knee far below the other = lunge, or split squat
 * when the feet stay apart between reps; straight legs and a leaning back = hinge; else squat.
 */
export function detectExercise(frames: FormFrame[], aspect: number): FormExercise | null {
  const seen = frames.filter((f) => f.p) as { t: number; p: FormPoint[] }[];
  if (seen.length < 6) return null;
  const mean = (p: FormPoint[], i: number) => (p[i]!.y + p[i + 1]!.y) / 2;
  if (seen.filter(({ p }) => mean(p, 11) > mean(p, 25)).length > seen.length / 2)
    return "bridge";

  const st = seen.map((f) => stance(f.p, aspect));
  const leg =
    share(
      st.map((x) => x.leg),
      0.8,
    ) || 1;
  const knees = smooth(
    st.map((x) => x.knees / leg),
    3,
  );
  const deepest = share(knees, 0.95);
  if (deepest > 0.28) {
    // Between two reps: do the feet come back together (lunge) or stay apart (split squat)?
    const feet = st.map((x) => x.feet / leg);
    const deep = knees.map((k) => k > 0.75 * deepest);
    const first = deep.indexOf(true);
    const last = deep.lastIndexOf(true);
    let apart = 0;
    let together = 0;
    for (let a = first; a <= last; a++) {
      if (deep[a]) continue;
      let b = a;
      while (b < last && !deep[b]) b++;
      if (b - a >= 3) {
        if (Math.min(...feet.slice(a, b)) < 0.35) together++;
        else apart++;
      }
      a = b;
    }
    // Only one rep: look at how she stands just before and after it.
    if (!apart && !together) {
      const t0 = seen[first]!.t;
      const t1 = seen[last]!.t;
      const near = feet.filter(
        (_, i) =>
          (seen[i]!.t < t0 && t0 - seen[i]!.t < 1.5) ||
          (seen[i]!.t > t1 && seen[i]!.t - t1 < 1.5),
      );
      return near.length && Math.min(...near) < 0.35 ? "lunge" : "split";
    }
    return together >= apart / 2 ? "lunge" : "split";
  }
  const knee = seen.map(({ p }) => {
    const k = p[25]!.v + p[27]!.v >= p[26]!.v + p[28]!.v ? 0 : 1;
    const at = (i: number) => ({ x: p[i + k]!.x * aspect, y: p[i + k]!.y });
    return jointAngle(at(23), at(25), at(27));
  });
  const lean = seen.map(({ p }) => {
    const x = ((p[11]!.x + p[12]!.x - p[23]!.x - p[24]!.x) / 2) * aspect;
    return (
      (Math.atan2(Math.abs(x), Math.max(0.001, mean(p, 23) - mean(p, 11))) * 180) /
      Math.PI
    );
  });
  return share(knee, 0.1) > 115 && share(lean, 0.9) > 40 ? "hinge" : "squat";
}

/** Split squat: only the longest stretch with the feet apart, not stepping in and out of it. */
function inStance(frames: FormFrame[], aspect: number): FormFrame[] {
  const st = frames.map((f) => (f.p ? stance(f.p, aspect) : null));
  const leg =
    share(
      st.flatMap((x) => (x ? [x.leg] : [])),
      0.8,
    ) || 1;
  let best: [number, number] = [0, 0];
  let from = -1;
  let gone = 0;
  st.forEach((x, i) => {
    if (x && x.feet / leg > 0.5) {
      if (from < 0) from = i;
      gone = 0;
      if (i + 1 - from > best[1] - best[0]) best = [from, i + 1];
    } else if (++gone > 4) from = -1;
  });
  return best[1] - best[0] >= 6 ? frames.slice(...best) : frames;
}

/** Everything the screen, the share video and the AI report need, from the raw frames. */
export function analyzeForm(
  raw: FormFrame[],
  aspect: number,
  exercise: FormExercise = "squat",
) {
  // Lying down, the model's 3D points lag behind the picture (seen on Coach Chanveer's own
  // bridges: hips lifted in the picture, still low in 3D), so the bridge uses the picture.
  const flat = exercise === "bridge";
  const frames = flat
    ? raw.map((f) => ({
        t: f.t,
        p: f.p && f.p.map((q) => ({ x: q.x, y: q.y, v: q.v })),
      }))
    : exercise === "split"
      ? inStance(raw, aspect)
      : raw;
  const info: MeasureInfo = { mode: "2d", tilt: 0, used: 0 };
  const measures = measureFrames(frames, aspect, undefined, 0.5, info, exercise);
  const reps = findReps(measures, exercise);
  const scored = reps.map((r) => {
    const checks = formChecks(r, exercise);
    return { ...r, checks, score: repScore(checks) };
  });
  const first = reps[0];
  const last = reps[reps.length - 1];
  const series = cleanSeries(measures);
  const main = SIGNAL[exercise].of;
  const peakOf = (r: RepMeasure) =>
    exercise === "bridge"
      ? -r.hipPeak
      : exercise === "hinge"
        ? r.hipPeak
        : onFrontLeg(exercise)
          ? r.frontThigh
          : r.thighBottom;
  return {
    exercise,
    side: "both" as const,
    framesAnalysed: frames.length,
    framesWithBody: frames.filter((f) => f.p).length,
    measure: info,
    /** The cleaned angles over time, for the "how we measured" chart. */
    trace: measures.map((x, i) => ({
      t: x.t,
      main: round(series[main][i]!),
      torso: round(series.torso[i]!),
    })),
    main,
    reps: scored,
    average: scored.length ? Math.round(avg(scored.map((r) => r.score))) : 0,
    summary: summarizeReps(reps),
    motion: readMotion(frames, aspect, reps, exercise),
    /** Did range or speed slip by the last rep? */
    fatigue:
      first && last && reps.length >= 3
        ? {
            depthDrop: round(peakOf(last) - peakOf(first)),
            upSlower: round(last.upSec - first.upSec, 2),
          }
        : null,
  };
}
export type FormAnalysis = ReturnType<typeof analyzeForm>;

/* ---------------------------------------------------------------- who can open it */

/**
 * Who can open Form check while it is a private test (Admin -> Settings):
 * - "listed": only the people on the email list.
 * - "staff": owners, admins and coaches, plus the people on the list.
 * Members are left out on purpose: they first need the AI notice and the Privacy Policy line.
 */
export const FORM_CHECK_SETTING = "form_check_testers";
export type FormCheckAudience = "listed" | "staff";
export interface FormCheckSettings {
  audience: FormCheckAudience;
  testers: string[];
}
const FORM_CHECK_STAFF = ["owner", "admin", "coach"];

/** Settings from before 2026-12-23 are a plain list of emails. */
export function parseFormCheckSettings(raw: unknown): FormCheckSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { audience: "listed", testers: parseEmails(raw) };
  const v = raw as Record<string, unknown>;
  return {
    audience: v.audience === "staff" ? "staff" : "listed",
    testers: parseEmails(v.testers),
  };
}

export function canFormCheck(
  viewer: { staffRoles: readonly string[]; email?: string | null },
  settings: FormCheckSettings,
): boolean {
  if (
    settings.audience === "staff" &&
    viewer.staffRoles.some((r) => FORM_CHECK_STAFF.includes(r))
  )
    return true;
  const email = (viewer.email ?? "").trim().toLowerCase();
  return email !== "" && settings.testers.includes(email);
}
