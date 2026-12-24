/**
 * "Move like Chanveer": the coach's whole rep, not just its deepest point.
 *
 * A rep is read as the angles of the shin, thigh and torso through 25 moments (going into the
 * rep, holding, coming out). Angles have no body size in them, so the coach's movement can be
 * drawn again with the member's OWN leg and back lengths, standing on her own feet: what this
 * rep would look like if she moved exactly like the coach. Nothing here compares bodies.
 */
import {
  onFrontLeg,
  despike,
  smooth,
  type FormExercise,
  type FormFrame,
  type RepMeasure,
} from "./form-check";

type V3 = [number, number, number];
type V2 = { x: number; y: number };
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => add([0, 0, 0], a, 1 / (len(a) || 1));
const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1]! : 0;
};
const deg = (x: number, y: number) => (Math.atan2(x, y) * 180) / Math.PI;
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Moments in one rep: 0-9 going in, 10-14 in the hardest position, 15-24 coming out. */
export const PHASES = 25;
const IN = 10;
const HOLD = 5;

/**
 * Direction of each body part in degrees from straight up, positive towards the toes:
 * shin (ankle to knee), thigh (knee to hip), torso (hip to shoulder); for a lunge also the
 * back leg (hip to knee, knee to ankle).
 */
export const PARTS = ["shin", "thigh", "torso", "backThigh", "backShin"] as const;
export type BodyPart = (typeof PARTS)[number];
export type BodyAngles = Record<BodyPart, number>;

export interface CoachMotion {
  /** PHASES rows of [shin, thigh, torso, backThigh, backShin]. */
  path: number[][];
  inSec: number;
  holdSec: number;
  outSec: number;
}

export interface RepMotion extends CoachMotion {
  n: number;
  start: number;
  peakFrom: number;
  peakTo: number;
  end: number;
  /** When she reached each of the PHASES moments. */
  times: number[];
  /** How her body looks in the picture, for drawing the coach on her video. */
  view: {
    /** 1 when her toes point right in the picture, -1 when they point left. */
    toes: 1 | -1;
    /** PHASES rows: how each body part leans in the flat picture, in the same order as path. */
    lean: number[][];
    /** PHASES rows: how long each body part looks, in picture heights. */
    size: number[][];
  };
}

const J = {
  shoulder: [11, 12],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
  heel: [29, 30],
  toe: [31, 32],
} as const;

interface Leg {
  side: 0 | 1;
  conf: number;
  w: Record<keyof typeof J, V3>;
  px: Record<keyof typeof J, V2>;
}

/** Both legs of one frame, in metres when the model gives 3D points, else from the picture. */
function legsOf(f: FormFrame, aspect: number): Leg[] {
  if (!f.p) return [];
  const out: Leg[] = [];
  for (const side of [0, 1] as const) {
    const w = {} as Leg["w"];
    const px = {} as Leg["px"];
    let conf = 0;
    for (const k of Object.keys(J) as (keyof typeof J)[]) {
      const q = f.p[J[k][side]];
      if (!q) return [];
      px[k] = { x: q.x * aspect, y: q.y };
      w[k] = q.w ?? [q.x * aspect, q.y, 0];
      if (k !== "heel" && k !== "toe") conf += q.v / 4;
    }
    if (conf >= 0.5) out.push({ side, conf, w, px });
  }
  return out;
}

/** The leg in front: its knee is further towards the toes than the hip. */
function frontLeg(legs: Leg[], fwd: V3): { front: Leg; back: Leg } {
  const lead = (l: Leg) => dot(sub(l.w.knee, l.w.hip), fwd);
  const s = [...legs].sort((a, b) => lead(b) - lead(a));
  return { front: s[0]!, back: s[s.length - 1]! };
}

/** Straight up and towards-the-toes for one rep. */
function axes(frames: { f: FormFrame; legs: Leg[] }[], rest: number, ex: FormExercise) {
  const cam: V3 = [0, -1, 0];
  let up = cam;
  if (ex !== "bridge") {
    let acc: V3 = [0, 0, 0];
    for (const { f, legs } of frames)
      if (Math.abs(f.t - rest) < 0.35)
        for (const l of legs) acc = add(acc, norm(sub(l.w.shoulder, l.w.ankle)), l.conf);
    const c = norm(acc);
    if (len(acc) && dot(c, cam) > Math.cos((20 * Math.PI) / 180)) up = c;
  }
  let f: V3 = [0, 0, 0];
  for (const { legs } of frames)
    for (const l of legs) f = add(f, sub(l.w.toe, l.w.heel), l.conf);
  f = add(f, up, -dot(f, up));
  return { up, fwd: norm(f) };
}

/** Reads every rep's movement. Reps that cannot be read well are left out. */
export function readMotion(
  frames: FormFrame[],
  aspect: number,
  reps: RepMeasure[],
  ex: FormExercise,
): RepMotion[] {
  const all = frames.map((f) => ({ f, legs: legsOf(f, aspect) }));
  const out: RepMotion[] = [];
  for (const rep of reps) {
    const part = all.filter(
      ({ f, legs }) => legs.length && f.t >= rep.start - 0.3 && f.t <= rep.end + 0.3,
    );
    if (part.length < 8) continue;
    const { up, fwd } = axes(part, rep.start, ex);
    if (!len(fwd)) continue;
    const toes = fwd[0] < 0 ? -1 : 1;
    const rows = part.map(({ f, legs }) => {
      const use = onFrontLeg(ex) ? [frontLeg(legs, fwd).front] : legs;
      const back = frontLeg(legs, fwd).back;
      const parts: [Leg[], keyof typeof J, keyof typeof J][] = [
        [use, "ankle", "knee"],
        [use, "knee", "hip"],
        [legs, "hip", "shoulder"],
        [[back], "hip", "knee"],
        [[back], "knee", "ankle"],
      ];
      const a: number[] = [];
      const lean: number[] = [];
      const size: number[] = [];
      for (const [ls, from, to] of parts) {
        let x = 0;
        let y = 0;
        let px = 0;
        let py = 0;
        let sum = 0;
        for (const l of ls) {
          const d = norm(sub(l.w[to], l.w[from]));
          const c = l.conf ** 2;
          x += dot(d, fwd) * c;
          y += dot(d, up) * c;
          px += (l.px[to].x - l.px[from].x) * toes * c;
          py -= (l.px[to].y - l.px[from].y) * c;
          sum += c;
        }
        a.push(deg(x, y));
        lean.push(deg(px, py));
        size.push(Math.hypot(px, py) / sum);
      }
      return { t: f.t, a, lean, size };
    });
    // A leg pointing straight down sits at the +180/-180 edge: unroll so it does not jump.
    const calm = (v: number[]) => {
      for (let i = 1; i < v.length; i++) {
        while (v[i]! - v[i - 1]! > 180) v[i]! -= 360;
        while (v[i]! - v[i - 1]! < -180) v[i]! += 360;
      }
      const turn = Math.round(med(v) / 360) * 360;
      return smooth(despike(v, 7, 3), 5).map((x) => x - turn);
    };
    const series = PARTS.map((_, k) => calm(rows.map((r) => r.a[k]!)));
    const leans = PARTS.map((_, k) => calm(rows.map((r) => r.lean[k]!)));
    const sizes = PARTS.map((_, k) =>
      smooth(
        despike(
          rows.map((r) => r.size[k]!),
          7,
          3,
        ),
        5,
      ),
    );
    const at = (t: number, k: number, from = series) => {
      const s = from[k]!;
      let i = 0;
      while (i < rows.length - 2 && rows[i + 1]!.t < t) i++;
      const a = rows[i]!;
      const b = rows[Math.min(rows.length - 1, i + 1)]!;
      const m = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
      return s[i]! + (s[Math.min(s.length - 1, i + 1)]! - s[i]!) * m;
    };
    const times = momentTimes(rep, (t) => [at(t, 0), at(t, 1), at(t, 2)]);
    const sample = (from: number[][]) =>
      times.map((t) => PARTS.map((_, k) => at(t, k, from)));
    const path = sample(series).map((r) => r.map(r1));
    out.push({
      n: rep.n,
      start: rep.start,
      peakFrom: rep.peakFrom,
      peakTo: rep.peakTo,
      end: rep.end,
      times,
      path,
      inSec: r1(rep.peakFrom - rep.start),
      holdSec: r1(rep.peakTo - rep.peakFrom),
      outSec: r1(rep.end - rep.peakTo),
      view: { toes, lean: sample(leans), size: sample(sizes) },
    });
  }
  return out;
}

type Times = Pick<RepMotion, "start" | "peakFrom" | "peakTo" | "end">;
/**
 * The moment of each phase, by how far through the movement she is and not by the clock: a slow
 * start would otherwise shift every position. Speed is judged on its own (inSec, outSec).
 */
function momentTimes(r: Times, pose: (t: number) => number[]): number[] {
  const peak = pose((r.peakFrom + r.peakTo) / 2);
  /** Times at which the pose has gone 0, 1/n, 2/n ... of the way from rest to the peak. */
  const reach = (rest: number, top: number, n: number) => {
    const a = pose(rest);
    const dir = peak.map((v, k) => v - a[k]!);
    const size = dir.reduce((x, d) => x + d * d, 0) || 1;
    const far = (t: number) =>
      pose(t).reduce((x, v, k) => x + (v - a[k]!) * dir[k]!, 0) / size;
    const full = Math.max(0.5, far(top));
    const STEPS = 120;
    const out = [rest];
    let s = 1;
    for (let i = 1; i < n; i++) {
      while (s < STEPS && far(rest + ((top - rest) * s) / STEPS) < (full * i) / n) s++;
      out.push(rest + ((top - rest) * s) / STEPS);
    }
    return out;
  };
  const going = reach(r.start, r.peakFrom, IN);
  const hold = Array.from(
    { length: HOLD },
    (_, i) => r.peakFrom + ((r.peakTo - r.peakFrom) * i) / (HOLD - 1),
  );
  const coming = reach(r.end, r.peakTo, PHASES - IN - HOLD).reverse();
  return [...going, ...hold, ...coming];
}
/** Where in the rep a moment is, 0 to PHASES - 1 (stays at the ends outside the rep). */
export function phaseAt(r: Pick<RepMotion, "times">, t: number): number {
  const x = r.times;
  if (t <= x[0]!) return 0;
  for (let i = 1; i < x.length; i++)
    if (t <= x[i]!) return i - 1 + (t - x[i - 1]!) / Math.max(0.001, x[i]! - x[i - 1]!);
  return PHASES - 1;
}

/** One movement from several reps: the middle value at each moment, so one odd rep cannot bend it. */
export function averageMotion(reps: CoachMotion[]): CoachMotion | null {
  if (!reps.length) return null;
  return {
    path: Array.from({ length: PHASES }, (_, i) =>
      PARTS.map((_, k) => med(reps.map((r) => r.path[i]![k]!))),
    ),
    inSec: med(reps.map((r) => r.inSec)),
    holdSec: med(reps.map((r) => r.holdSec)),
    outSec: med(reps.map((r) => r.outSec)),
  };
}

export function validMotion(m: unknown): m is CoachMotion {
  const x = m as CoachMotion | null;
  const ok = (n: unknown, lo: number, hi: number) =>
    typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
  return (
    !!x &&
    Array.isArray(x.path) &&
    x.path.length === PHASES &&
    x.path.every(
      (r) =>
        Array.isArray(r) && r.length === PARTS.length && r.every((v) => ok(v, -400, 400)),
    ) &&
    ok(x.inSec, 0, 20) &&
    ok(x.holdSec, 0, 20) &&
    ok(x.outSec, 0, 20)
  );
}

/* ---------------------------------------------------------------- how close is she */

/** Which parts count for each exercise, and how much. */
const WEIGHT: Record<FormExercise, Partial<Record<BodyPart, number>>> = {
  squat: { thigh: 0.4, torso: 0.35, shin: 0.25 },
  bridge: { thigh: 0.5, torso: 0.3, shin: 0.2 },
  lunge: { thigh: 0.35, torso: 0.3, shin: 0.15, backThigh: 0.2 },
  split: { thigh: 0.35, torso: 0.3, shin: 0.15, backThigh: 0.2 },
  hinge: { torso: 0.45, thigh: 0.3, shin: 0.25 },
};
/** One camera is good to about this many degrees: smaller gaps count as the same. */
export const SAME_DEGREES = 7;
/** Past "the same", how many more degrees until nothing of the match is left. */
const FAR_DEGREES: Record<FormExercise, number> = {
  squat: 28,
  bridge: 16, // the hips only travel about 40 degrees, so small gaps mean more
  lunge: 28,
  split: 28,
  hinge: 28,
};
/** How much more the hardest position counts than the way in and out. */
const PEAK: Record<FormExercise, number> = {
  squat: 2,
  bridge: 4,
  lunge: 3,
  split: 3,
  hinge: 2,
};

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
  /** 0-100 for each moment of the rep, for the timeline under the video. */
  timeline: number[];
  /** The one thing that would make her rep look most like the coach's. */
  focus: string;
}

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

type Words = { peak: string; first: string; second: string };
const LABEL: Record<FormExercise, Partial<Record<BodyPart, string>>> = {
  squat: { thigh: "Depth (thighs)", torso: "Chest", shin: "Knees forward" },
  bridge: { thigh: "Hip height (thighs)", torso: "Back line", shin: "Shins" },
  lunge: {
    thigh: "Depth (front thigh)",
    torso: "Chest",
    shin: "Front shin",
    backThigh: "Back leg",
  },
  split: {
    thigh: "Depth (front thigh)",
    torso: "Chest",
    shin: "Front shin",
    backThigh: "Back leg",
  },
  hinge: { torso: "Chest", thigh: "Hips back (thighs)", shin: "Shins" },
};
/** Plain words for "her angle is bigger" / "smaller" than the coach's (signed angles). */
function say(ex: FormExercise, part: BodyPart, gap: number): string {
  const more = gap > 0;
  if (part === "torso")
    return ex === "bridge"
      ? more
        ? "shoulders-to-hips line flatter"
        : "shoulders-to-hips line steeper"
      : more
        ? "leaning more forward"
        : "more upright";
  if (part === "shin")
    return ex === "bridge"
      ? more
        ? "knees further over the toes"
        : "feet further away"
      : more
        ? "knees further forward"
        : "knees further back";
  if (part === "backThigh")
    return more ? "back knee less far back" : "back knee further back";
  // thigh: knee to hip points backwards (negative); closer to 0 = hips higher
  if (ex === "bridge") return more ? "hips higher" : "hips lower";
  if (ex === "hinge") return more ? "hips less far back" : "hips further back";
  return more ? "not as deep" : "deeper";
}
const CUE: Record<string, string> = {
  "not as deep": "Sit a little lower, like Chanveer.",
  deeper: "You go deeper than Chanveer. Keep it only if your heels stay down.",
  "leaning more forward": "Lift your chest, like Chanveer.",
  "more upright": "Let your chest come forward a little more, like Chanveer.",
  "knees further forward": "Send your hips back sooner, like Chanveer.",
  "knees further back": "Let your knees travel forward a little more, like Chanveer.",
  "hips lower": "Drive your hips a little higher, like Chanveer.",
  "hips higher": "Stop when your body is one straight line, like Chanveer.",
  "hips less far back":
    "Soften your knees and push your hips further back, like Chanveer.",
  "hips further back": "Keep your weight over the middle of your feet, like Chanveer.",
  "feet further away": "Bring your heels a little closer, like Chanveer.",
  "knees further over the toes": "Move your feet a little further away, like Chanveer.",
  "back knee less far back": "Step back a little further, like Chanveer.",
  "back knee further back": "Take a slightly shorter step back, like Chanveer.",
  "shoulders-to-hips line flatter": "Drive your hips a little higher, like Chanveer.",
  "shoulders-to-hips line steeper":
    "Stop when your body is one straight line, like Chanveer.",
  slower: "Move a little quicker, like Chanveer.",
  faster: "Slow it down, like Chanveer.",
};

/**
 * The mistakes a coach stops you for. Squat: not sitting low enough, and folding forward
 * instead of sitting down. Hip hinge: legs locked straight, so the hips never travel back. Averaged over the whole rep they hardly showed (a clearly shallow
 * set still got 91%), so at the bottom every degree past 10 costs extra, up to 30 points.
 */
function faults(hers: CoachMotion, coach: CoachMotion, ex: FormExercise): number {
  if (ex !== "squat" && ex !== "hinge") return 0;
  const past = (part: BodyPart, free = 10) => {
    const k = PARTS.indexOf(part);
    let gap = 0;
    for (let i = IN; i < IN + HOLD; i++)
      gap += wrap(hers.path[i]![k]! - coach.path[i]![k]!) / HOLD;
    return Math.max(0, gap - free);
  };
  const extra =
    ex === "squat"
      ? 1.5 * past("thigh") + past("torso")
      : 2 * past("thigh", SAME_DEGREES);
  return Math.min(30, extra);
}

export function matchMotion(
  hers: CoachMotion,
  coach: CoachMotion,
  ex: FormExercise,
  words: Words,
): FormMatch {
  const w = WEIGHT[ex];
  const parts = (Object.keys(w) as BodyPart[]).map((part) => {
    const k = PARTS.indexOf(part);
    return {
      part,
      weight: w[part]!,
      gaps: hers.path.map((row, i) => wrap(row[k]! - coach.path[i]![k]!)),
    };
  });
  const closeness = (gap: number) =>
    1 - Math.min(1, Math.max(0, Math.abs(gap) - SAME_DEGREES) / FAR_DEGREES[ex]);
  const timeline = Array.from({ length: PHASES }, (_, i) =>
    Math.round(100 * parts.reduce((s, p) => s + p.weight * closeness(p.gaps[i]!), 0)),
  );
  // The hardest position counts most: that is what a coach looks at first.
  const peak = (i: number) => (i >= IN && i < IN + HOLD ? PEAK[ex] : 1);
  const move =
    timeline.reduce((s, x, i) => s + x * peak(i), 0) /
    timeline.reduce((s, _, i) => s + peak(i), 0) /
    100;

  const STAGES: { from: number; to: number; word: string }[] = [
    { from: IN, to: IN + HOLD, word: words.peak },
    { from: 2, to: IN - 2, word: words.first },
    { from: IN + HOLD + 1, to: PHASES - 2, word: words.second },
  ];
  let focus = "";
  let worst = 0;
  const items: MatchItem[] = parts.map(({ part, weight, gaps }) => {
    // The stage of the rep where this part differs most.
    const st = STAGES.map((s) => {
      const g = gaps.slice(s.from, s.to);
      return { ...s, gap: g.reduce((a, b) => a + b, 0) / g.length };
    }).reduce((a, b) =>
      Math.abs(b.gap) > Math.max(SAME_DEGREES, Math.abs(a.gap) + 8) ? b : a,
    );
    const close = Math.abs(st.gap) <= SAME_DEGREES;
    const word = say(ex, part, st.gap);
    if (!close && Math.abs(st.gap) * weight > worst) {
      worst = Math.abs(st.gap) * weight;
      focus = CUE[word] ?? "";
    }
    const mid = (m: CoachMotion) => {
      const k = PARTS.indexOf(part);
      const g = m.path.slice(st.from, st.to).map((r) => r[k]!);
      const a = Math.abs(wrap(g.reduce((x, y) => x + y, 0) / g.length));
      // Thighs are easier to picture from level; everything else from upright.
      if (part !== "thigh") return `${Math.round(a)}°`;
      const level = Math.round(Math.abs(90 - a));
      return level <= 3 ? "level" : `${level}° ${a < 90 ? "above" : "below"} level`;
    };
    return {
      label: LABEL[ex][part]!,
      hers: mid(hers),
      coach: mid(coach),
      close,
      diff: close ? "like Chanveer" : `${word}, ${st.word}`,
    };
  });

  let tempo = 0;
  const speed = [
    { label: `Time ${words.first}`, a: hers.inSec, b: coach.inSec, share: 0.6 },
    { label: `Time ${words.second}`, a: hers.outSec, b: coach.outSec, share: 0.4 },
  ];
  for (const s of speed) {
    // Up to a third quicker or slower is still the same rhythm.
    const off = Math.abs(Math.log((s.a + 0.2) / (s.b + 0.2)));
    const close = off <= 0.34;
    tempo += s.share * (1 - Math.min(1, Math.max(0, off - 0.34) / 0.9));
    const word = s.a > s.b ? "slower" : "faster";
    if (!close && !focus) focus = CUE[word]!;
    items.push({
      label: s.label,
      hers: `${s.a} s`,
      coach: `${s.b} s`,
      close,
      diff: close ? "like Chanveer" : word,
    });
  }
  return {
    percent: Math.max(
      0,
      Math.round(100 * (0.88 * move + 0.12 * tempo) - faults(hers, coach, ex)),
    ),
    items,
    timeline,
    focus: focus || "You move like Chanveer. Add a rep or a little weight next time.",
  };
}

/** A movement part of the way from one style to another. */
function blend(a: CoachMotion, b: CoachMotion, k: number): CoachMotion {
  const mix = (x: number, y: number) => r1(x + (y - x) * k);
  return {
    path: a.path.map((r, i) => r.map((v, j) => r1(v + wrap(b.path[i]![j]! - v) * k))),
    inSec: mix(a.inSec, b.inSec),
    holdSec: mix(a.holdSec, b.holdSec),
    outSec: mix(a.outSec, b.outSec),
  };
}

/** The coach's style she is closest to (for example with or without weights), and how close. */
export function bestMatch(
  hers: CoachMotion,
  styles: CoachMotion[],
  ex: FormExercise,
  words: Words,
): { coach: CoachMotion; match: FormMatch } | null {
  let best: { coach: CoachMotion; match: FormMatch } | null = null;
  // Her coach does not move identically every day: anything between two of her styles is hers too.
  const all = [...styles];
  styles.forEach((a, i) =>
    styles.slice(i + 1).forEach((b) => {
      for (const k of [0.25, 0.5, 0.75]) all.push(blend(a, b, k));
    }),
  );
  for (const coach of all) {
    const match = matchMotion(hers, coach, ex, words);
    if (!best || match.percent > best.match.percent) best = { coach, match };
  }
  return best;
}

/* ---------------------------------------------------------------- the coach on her video */

export interface GhostPose {
  ankle: V2;
  knee: V2;
  hip: V2;
  shoulder: V2;
  head: V2;
  headSize: number;
  backKnee: V2 | null;
  backAnkle: V2 | null;
  /** 0-1: fades in as a rep starts and out after it ends. */
  strength: number;
}

/**
 * Where the coach's body would be at this moment, in the member's own video: her lengths, her
 * feet, her pace, the coach's angles. x is in picture heights (multiply by the height, like y).
 *
 * Each body part starts where hers is in the picture and turns by the difference between her
 * angle and the coach's. The 3D points lean a few degrees away from the flat picture, so
 * drawing the coach's angles directly put the figure above her body even on a perfect rep.
 */
export function ghostAt(
  frames: FormFrame[],
  aspect: number,
  motion: RepMotion[],
  coach: CoachMotion,
  ex: FormExercise,
  t: number,
): GhostPose | null {
  const near = 0.6;
  const rep = motion.find((m) => t >= m.start - near && t <= m.end + near);
  if (!rep) return null;
  const { toes } = rep.view;
  // Her feet: the middle of a few frames, so the figure does not shake with the tracking.
  const feet: { ankle: V2; hip: V2 }[] = [];
  const heads: V2[] = [];
  for (const f of frames) {
    if (Math.abs(f.t - t) > 0.25) continue;
    const legs = legsOf(f, aspect);
    if (!legs.length) continue;
    // Both feet on the floor: the point between them, as the body parts are averaged the same way.
    const use = onFrontLeg(ex) ? [frontLeg(legs, [toes, 0, 0]).front] : legs;
    const between = (j: "ankle" | "hip"): V2 => {
      const sum = use.reduce((a, l) => a + l.conf ** 2, 0);
      return {
        x: use.reduce((a, l) => a + l.px[j].x * l.conf ** 2, 0) / sum,
        y: use.reduce((a, l) => a + l.px[j].y * l.conf ** 2, 0) / sum,
      };
    };
    feet.push({ ankle: between("ankle"), hip: between("hip") });
    // Middle of the ears, or the nose when no ear is seen, measured from her shoulders.
    const ears = [f.p![7], f.p![8]].filter((q) => q && q.v >= 0.4);
    const seen = ears.length ? ears : [f.p![0]].filter((q) => q && q.v >= 0.4);
    if (!seen.length) continue;
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    heads.push({
      x: mean(seen.map((q) => q!.x * aspect)) - mean(legs.map((l) => l.px.shoulder.x)),
      y: mean(seen.map((q) => q!.y)) - mean(legs.map((l) => l.px.shoulder.y)),
    });
  }
  if (!feet.length) return null;
  const mid = (vs: V2[]): V2 => ({
    x: med(vs.map((v) => v.x)),
    y: med(vs.map((v) => v.y)),
  });
  const ankle = mid(feet.map((q) => q.ankle));
  const ph = phaseAt(rep, t);
  const i = Math.min(PHASES - 2, Math.floor(ph));
  const now = (rows: number[][], k: number) =>
    rows[i]![k]! + (rows[i + 1]![k]! - rows[i]![k]!) * (ph - i);
  const gap = (k: number) => wrap(now(coach.path, k) - now(rep.path, k));
  const size = (k: number) => now(rep.view.size, k);
  const step = (from: V2, k: number): V2 => {
    const a = ((now(rep.view.lean, k) + gap(k)) * Math.PI) / 180;
    return {
      x: from.x + toes * Math.sin(a) * size(k),
      y: from.y - Math.cos(a) * size(k),
    };
  };
  const knee = step(ankle, 0);
  const hip = step(knee, 1);
  const shoulder = step(hip, 2);
  // Her own head on the coach's shoulders, turned with the back.
  const own = heads.length
    ? mid(heads)
    : {
        x: (shoulder.x - hip.x) * 0.42,
        y: (shoulder.y - hip.y) * 0.42,
      };
  const turn = heads.length ? (toes * gap(2) * Math.PI) / 180 : 0;
  const head = {
    x: shoulder.x + own.x * Math.cos(turn) - own.y * Math.sin(turn),
    y: shoulder.y + own.x * Math.sin(turn) + own.y * Math.cos(turn),
  };
  // Stepping in and out of a lunge she may stand somewhere else than the coach did. The figure
  // then stands beside her and only confuses, so it fades until it is back on her body.
  let on = 1;
  if (onFrontLeg(ex)) {
    const beside = Math.abs(med(feet.map((q) => q.hip.x)) - hip.x) / (size(0) + size(1));
    on = Math.max(0, Math.min(1, (0.4 - beside) / 0.15));
  }
  const backKnee = onFrontLeg(ex) ? step(hip, 3) : null;
  const out = t < rep.start ? rep.start - t : t > rep.end ? t - rep.end : 0;
  return {
    ankle,
    knee,
    hip,
    shoulder,
    head,
    headSize: size(2) * 0.2,
    backKnee,
    backAnkle: backKnee ? step(backKnee, 4) : null,
    strength: (1 - out / near) * on,
  };
}
