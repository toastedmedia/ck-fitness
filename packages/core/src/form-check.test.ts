import { describe, expect, it } from "vitest";
import {
  FORM_EXERCISES,
  FORM_EXERCISE_KEYS,
  analyzeForm,
  canFormCheck,
  detectExercise,
  filmedFromSide,
  findReps,
  jointAngle,
  measureFrames,
  parseFormCheckSettings,
  pickSide,
  repScore,
  squatChecks,
  type FormFrame,
  type FormPoint,
} from "./form-check";
import {
  averageMotion,
  bestMatch,
  ghostAt,
  matchMotion,
  validMotion,
  type CoachMotion,
} from "./form-motion";
import { checkFrontSquat } from "./form-front";
import { BUILT_IN_REFERENCES } from "./form-references";

const rad = (d: number) => (d * Math.PI) / 180;

/** A side-on squatter facing right (left side towards the camera). */
function pose(shin: number, thigh: number, torso: number, heelUp = 0): FormPoint[] {
  const L = 0.2;
  const A = { x: 0.5, y: 0.9 };
  const K = { x: A.x + Math.sin(rad(shin)) * L, y: A.y - Math.cos(rad(shin)) * L };
  const H = { x: K.x - Math.cos(rad(thigh)) * L, y: K.y - Math.sin(rad(thigh)) * L };
  const S = { x: H.x + Math.sin(rad(torso)) * 0.3, y: H.y - Math.cos(rad(torso)) * 0.3 };
  const pts: FormPoint[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.1 }));
  const put = (i: number, p: { x: number; y: number }) => (pts[i] = { ...p, v: 0.95 });
  put(11, S);
  put(23, H);
  put(25, K);
  put(27, A);
  put(29, { x: A.x - 0.03, y: A.y + 0.01 - heelUp });
  put(31, { x: A.x + 0.05, y: A.y + 0.01 });
  return pts;
}

/** n reps: 0.5 s standing, `down` s lowering, `up` s rising, 15 frames a second. */
function clip(n: number, down = 2, up = 1, bottom = { shin: 30, thigh: 5, torso: 35 }) {
  const frames: FormFrame[] = [];
  let t = 0;
  const step = 1 / 15;
  const push = (k: number) => {
    // k = 0 standing, 1 bottom
    frames.push({
      t: Math.round(t * 1000) / 1000,
      p: pose(bottom.shin * k, 90 - (90 - bottom.thigh) * k, bottom.torso * k),
    });
    t += step;
  };
  for (let r = 0; r < n; r++) {
    for (let i = 0; i < 8; i++) push(0);
    for (let i = 1; i <= down * 15; i++) push(i / (down * 15));
    for (let i = 1; i <= up * 15; i++) push(1 - i / (up * 15));
  }
  for (let i = 0; i < 8; i++) push(0);
  return frames;
}

describe("form check", () => {
  it("measures a joint angle", () => {
    expect(Math.round(jointAngle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }))).toBe(
      90,
    );
  });

  it("picks the side the camera sees", () => {
    expect(pickSide(clip(1))).toBe(0);
  });

  it("finds each rep with depth, lean and speed", () => {
    const reps = findReps(measureFrames(clip(3), 1));
    expect(reps).toHaveLength(3);
    for (const r of reps) {
      expect(Math.abs(r.thighBottom - 5)).toBeLessThanOrEqual(4);
      expect(Math.abs(r.torsoBottom - 35)).toBeLessThanOrEqual(4);
      expect(r.downSec).toBeGreaterThan(1.6);
      expect(r.kneeTop).toBeGreaterThan(170);
    }
  });

  it("ignores small bends that are not reps", () => {
    const frames = clip(2, 1, 1, { shin: 8, thigh: 70, torso: 8 });
    expect(findReps(measureFrames(frames, 1))).toHaveLength(0);
  });

  it("scores a good rep high and a fast, shallow rep lower", () => {
    const good = analyzeForm(clip(3), 1);
    expect(good.reps).toHaveLength(3);
    expect(good.average).toBeGreaterThanOrEqual(90);
    const bad = analyzeForm(clip(3, 0.6, 0.6, { shin: 20, thigh: 45, torso: 50 }), 1);
    expect(bad.reps.length).toBeGreaterThan(0);
    expect(bad.average).toBeLessThan(good.average);
    const checks = bad.reps[0]!.checks;
    expect(checks.find((c) => c.key === "depth")!.level).toBe("fix");
    expect(checks.find((c) => c.key === "lowering")!.level).toBe("fix");
  });

  it("matches the same movement and marks a different one", () => {
    const mine = averageMotion(analyzeForm(clip(3), 1).motion)!;
    const same = matchMotion(mine, mine, "squat", FORM_EXERCISES.squat);
    expect(same.percent).toBe(100);
    expect(same.items.every((i) => i.close)).toBe(true);
    const shallow = analyzeForm(clip(3, 2, 1, { shin: 20, thigh: 40, torso: 30 }), 1);
    const less = matchMotion(
      averageMotion(shallow.motion)!,
      mine,
      "squat",
      FORM_EXERCISES.squat,
    );
    expect(less.percent).toBeLessThan(90);
    expect(less.items[0]!.close).toBe(false);
    expect(less.focus.length).toBeGreaterThan(5);
  });

  it("does not care how long her legs are or how far away the phone is", () => {
    const small = clip(3).map((f) => ({
      t: f.t,
      p: f.p!.map((q) => ({ ...q, x: 0.4 + q.x * 0.5, y: 0.3 + q.y * 0.5 })),
    }));
    const a = averageMotion(analyzeForm(clip(3), 1).motion)!;
    const b = averageMotion(analyzeForm(small, 1).motion)!;
    expect(matchMotion(b, a, "squat", FORM_EXERCISES.squat).percent).toBe(100);
  });

  it("puts the coach on her own feet and body: the same movement lies on top of her", () => {
    const frames = clip(3);
    const a = analyzeForm(frames, 1);
    const mine = averageMotion(a.motion)!;
    const t = a.motion[1]!.peakFrom;
    const g = ghostAt(frames, 1, a.motion, mine, "squat", t)!;
    const her = frames.reduce((x, y) => (Math.abs(y.t - t) < Math.abs(x.t - t) ? y : x));
    for (const [q, i] of [
      [g.ankle, 27],
      [g.knee, 25],
      [g.hip, 23],
      [g.shoulder, 11],
    ] as const) {
      expect(Math.abs(q.x - her.p![i]!.x)).toBeLessThan(0.04);
      expect(Math.abs(q.y - her.p![i]!.y)).toBeLessThan(0.04);
    }
    expect(ghostAt(frames, 1, a.motion, mine, "squat", 999)).toBeNull();
  });

  it("stays on her body when the 3D points lean away from the picture", () => {
    // MediaPipe's 3D points lean some degrees compared with the flat picture.
    const k = rad(9);
    const frames = clip(3).map((f) => ({
      t: f.t,
      p: f.p!.map((q, i) => ({
        ...q,
        // ears a little in front of the shoulders
        ...(i === 7 || i === 8
          ? { x: f.p![11]!.x + 0.03, y: f.p![11]!.y - 0.08, v: 0.9 }
          : {}),
        w: [
          (q.x - 0.5) * Math.cos(k) - (q.y - 0.7) * Math.sin(k),
          (q.x - 0.5) * Math.sin(k) + (q.y - 0.7) * Math.cos(k),
          0,
        ] as [number, number, number],
      })),
    }));
    const a = analyzeForm(frames, 1);
    const t = a.motion[1]!.peakFrom;
    const g = ghostAt(frames, 1, a.motion, a.motion[1]!, "squat", t)!;
    const her = frames.reduce((x, y) => (Math.abs(y.t - t) < Math.abs(x.t - t) ? y : x));
    for (const [q, i] of [
      [g.knee, 25],
      [g.hip, 23],
      [g.shoulder, 11],
      [g.head, 7],
    ] as const)
      expect(Math.hypot(q.x - her.p![i]!.x, q.y - her.p![i]!.y)).toBeLessThan(0.03);
  });

  it("opens only for the people chosen in Admin", () => {
    const owner = { staffRoles: ["owner"], email: "Owner@ck.test" };
    const coach = { staffRoles: ["coach"], email: "coach@ck.test" };
    const support = { staffRoles: ["support"], email: "support@ck.test" };
    const member = { staffRoles: [], email: "member@ck.test" };
    // How it was saved before: a list of emails.
    const old = parseFormCheckSettings(["owner@ck.test"]);
    expect(old).toEqual({ audience: "listed", testers: ["owner@ck.test"] });
    expect([owner, coach, support, member].map((v) => canFormCheck(v, old))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    const team = parseFormCheckSettings({ audience: "staff", testers: "member@ck.test" });
    expect([owner, coach, support, member].map((v) => canFormCheck(v, team))).toEqual([
      true,
      true,
      false,
      true,
    ]);
    const none = parseFormCheckSettings(null);
    expect(canFormCheck(owner, none)).toBe(false);
    expect(canFormCheck({ staffRoles: [], email: "" }, none)).toBe(false);
    expect(parseFormCheckSettings({ audience: "members" }).audience).toBe("listed");
  });

  it("ships Chanveer's own movement for every exercise", () => {
    for (const ex of FORM_EXERCISE_KEYS) {
      const styles = BUILT_IN_REFERENCES[ex].motions;
      expect(styles.length).toBeGreaterThan(0);
      expect(styles.every(validMotion)).toBe(true);
      const info = FORM_EXERCISES[ex];
      expect(bestMatch(styles[0]!, styles, ex, info)!.match.percent).toBe(100);
      // half the range is clearly not the same rep
      // (her first split squat style is a small pulse, so take a full one)
      const m = styles[ex === "split" ? 1 : 0]!;
      const half: CoachMotion = {
        ...m,
        path: m.path.map((r) =>
          r.map((v, i) => m.path[0]![i]! + (v - m.path[0]![i]!) * 0.5),
        ),
      };
      expect(bestMatch(half, styles, ex, info)!.match.percent).toBeLessThan(85);
    }
  });

  it("lines reps up by movement, so a slow rep is only marked for its speed", () => {
    const quick = averageMotion(analyzeForm(clip(3, 1, 1), 1).motion)!;
    const slow = averageMotion(analyzeForm(clip(3, 4, 1), 1).motion)!;
    const m = matchMotion(slow, quick, "squat", FORM_EXERCISES.squat);
    expect(Math.min(...m.timeline)).toBeGreaterThanOrEqual(95);
    expect(m.items.filter((i) => !i.close).map((i) => i.diff)).toEqual(["slower"]);
  });

  it("works out the exercise by itself", () => {
    // A side view with both legs drawn: ankles, knees and hip placed in the picture.
    const at = (
      hip: [number, number],
      lean: number,
      knees: [number, number][],
      ankles: [number, number][],
    ): FormPoint[] => {
      const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0.9 }));
      const put = (i: number, [x, y]: [number, number]) => (p[i] = { x, y, v: 0.9 });
      const sh: [number, number] = [
        hip[0] + 0.25 * Math.sin(rad(lean)),
        hip[1] - 0.25 * Math.cos(rad(lean)),
      ];
      for (const s of [0, 1]) {
        put(11 + s, sh);
        put(23 + s, hip);
        put(25 + s, knees[s]!);
        put(27 + s, ankles[s]!);
      }
      return p;
    };
    const stand = at([0.5, 0.5], 0, [[0.5, 0.7], [0.5, 0.7]], [[0.5, 0.9], [0.5, 0.9]]); // prettier-ignore
    const squat = at([0.35, 0.68], 35, [[0.55, 0.7], [0.55, 0.7]], [[0.5, 0.9], [0.5, 0.9]]); // prettier-ignore
    const lunge = at([0.5, 0.7], 5, [[0.7, 0.7], [0.45, 0.88]], [[0.7, 0.9], [0.26, 0.88]]); // prettier-ignore
    const split = at([0.5, 0.56], 5, [[0.65, 0.71], [0.42, 0.74]], [[0.7, 0.9], [0.26, 0.88]]); // prettier-ignore
    const hinge = at([0.42, 0.52], 75, [[0.5, 0.7], [0.5, 0.7]], [[0.5, 0.9], [0.5, 0.9]]); // prettier-ignore
    const bridge = at([0.5, 0.75], -110, [[0.7, 0.65], [0.7, 0.65]], [[0.72, 0.9], [0.72, 0.9]]); // prettier-ignore
    const reps = (top: FormPoint[], low: FormPoint[]): FormFrame[] =>
      Array.from({ length: 60 }, (_, i) => ({
        t: i / 15,
        p: Math.floor(i / 10) % 2 ? low : top,
      }));
    expect(detectExercise(reps(stand, squat), 1)).toBe("squat");
    expect(detectExercise(reps(stand, lunge), 1)).toBe("lunge");
    expect(detectExercise(reps(split, lunge), 1)).toBe("split");
    expect(detectExercise(reps(stand, hinge), 1)).toBe("hinge");
    expect(detectExercise(reps(bridge, bridge), 1)).toBe("bridge");
    expect(detectExercise([], 1)).toBeNull();
    // One rep only, which is what a short clip holds.
    expect(detectExercise(reps(split, lunge).slice(0, 25), 1)).toBe("split");
    expect(detectExercise(reps(stand, lunge).slice(0, 25), 1)).toBe("lunge");
  });

  it("accepts a movement between two of the coach's own styles", () => {
    const [a, b] = BUILT_IN_REFERENCES.lunge.motions;
    const half = {
      ...a!,
      path: a!.path.map((r, i) =>
        r.map((v, j) => v + (((b!.path[i]![j]! - v + 540) % 360) - 180) / 2),
      ),
    };
    const words = FORM_EXERCISES.lunge;
    expect(bestMatch(half, [a!, b!], "lunge", words)!.match.percent).toBeGreaterThan(97);
  });

  it("knows a video filmed from the front", () => {
    const wide = (gap: number) =>
      clip(1).map((f) => {
        const p = f.p!.map((q) => ({ ...q }));
        p[12] = { ...p[11]!, x: p[11]!.x + gap };
        p[24] = { ...p[23]!, x: p[23]!.x + gap };
        return { t: f.t, p };
      });
    expect(filmedFromSide(wide(0.03), 1)).toBe(true);
    expect(filmedFromSide(wide(0.21), 1)).toBe(false);
  });

  it("refuses a broken reference", () => {
    expect(validMotion(null)).toBe(false);
    expect(validMotion({ path: [[1, 2]], inSec: 1, holdSec: 1, outSec: 1 })).toBe(false);
  });

  it("lowers the score for lifted heels", () => {
    const rep = findReps(measureFrames(clip(1), 1))[0]!;
    expect(repScore(squatChecks({ ...rep, heelLiftMax: 0.3 }))).toBeLessThan(
      repScore(squatChecks(rep)),
    );
  });

  it("times the lowering from when she really starts to move", () => {
    const reps = findReps(measureFrames(clip(3, 2, 1), 1));
    for (const r of reps) {
      expect(Math.abs(r.downSec - 2)).toBeLessThanOrEqual(0.35);
      expect(Math.abs(r.upSec - 1)).toBeLessThanOrEqual(0.3);
    }
  });

  it("is not thrown by left/right mix-ups or glitch frames", () => {
    const frames = clip(3).map((f, i) => {
      const p = f.p!.map((q) => ({ ...q }));
      // the far leg, slightly offset and less sure
      for (const [a, b] of [
        [11, 12],
        [23, 24],
        [25, 26],
        [27, 28],
        [29, 30],
        [31, 32],
      ] as const)
        p[b] = { x: p[a]!.x + 0.01, y: p[a]!.y, v: 0.7 };
      // MediaPipe swapping the labels every few frames
      if (i % 4 === 0)
        for (const [a, b] of [
          [11, 12],
          [23, 24],
          [25, 26],
          [27, 28],
          [29, 30],
          [31, 32],
        ] as const)
          [p[a], p[b]] = [p[b]!, p[a]!];
      // a glitch: the knee jumps across the picture for one frame
      if (i % 13 === 5) {
        p[25] = { x: 0.1, y: 0.2, v: 0.9 };
        p[26] = { x: 0.1, y: 0.2, v: 0.9 };
      }
      return { t: f.t, p };
    });
    const reps = findReps(measureFrames(frames, 1));
    expect(reps).toHaveLength(3);
    for (const r of reps) {
      expect(Math.abs(r.thighBottom - 5)).toBeLessThanOrEqual(5);
      expect(Math.abs(r.torsoBottom - 35)).toBeLessThanOrEqual(5);
    }
  });

  it("uses 3D points: a phone at 45 degrees and tilted still reads true angles", () => {
    // Body in 3D (metres, y down), facing +x; the camera looks from 45 degrees and is rolled 10.
    const turn = rad(45);
    const roll = rad(10);
    const view = (x: number, y: number, z: number): [number, number, number] => {
      const x1 = x * Math.cos(turn) + z * Math.sin(turn);
      const z1 = -x * Math.sin(turn) + z * Math.cos(turn);
      return [
        x1 * Math.cos(roll) - y * Math.sin(roll),
        x1 * Math.sin(roll) + y * Math.cos(roll),
        z1,
      ];
    };
    const frames = clip(3).map((f) => ({
      t: f.t,
      p: f.p!.map((q) => {
        const w = view(q.x - 0.5, q.y - 0.7, 0);
        // the flat picture is the (distorted) projection
        return { x: 0.5 + w[0], y: 0.7 + w[1], v: q.v, w };
      }),
    }));
    const info = { mode: "2d" as const, tilt: 0, used: 0 } as {
      mode: "2d" | "3d";
      tilt: number;
      used: number;
    };
    const reps = findReps(measureFrames(frames, 1, undefined, 0.5, info));
    expect(info.mode).toBe("3d");
    expect(Math.abs(info.tilt - 10)).toBeLessThanOrEqual(2);
    expect(reps).toHaveLength(3);
    for (const r of reps) {
      expect(Math.abs(r.thighBottom - 5)).toBeLessThanOrEqual(4);
      expect(Math.abs(r.torsoBottom - 35)).toBeLessThanOrEqual(4);
    }
  });
});

describe("squat mistakes", () => {
  const info = FORM_EXERCISES.squat;
  const styles = BUILT_IN_REFERENCES.squat.motions;
  const match = (bottom: { shin: number; thigh: number; torso: number }) =>
    bestMatch(
      averageMotion(analyzeForm(clip(3, 1, 0.8, bottom), 1, "squat").motion)!,
      styles,
      "squat",
      info,
    )!.match.percent;

  it("takes a shallow squat and a folded-forward squat down clearly", () => {
    const good = match({ shin: 25, thigh: 9, torso: 35 });
    expect(good).toBeGreaterThan(90);
    expect(match({ shin: 25, thigh: 32, torso: 35 })).toBeLessThan(good - 15);
    expect(match({ shin: 10, thigh: 40, torso: 65 })).toBeLessThan(50);
  });

  it("takes a straight-legged hinge down, and keeps the soft-kneed one", () => {
    const [right] = BUILT_IN_REFERENCES.hinge.motions;
    const straight: CoachMotion = {
      ...right!,
      path: right!.path.map((p) => [p[0]!, p[1]! / 2, p[2]!, p[3]!, p[4]!]),
    };
    const hinge = (m: CoachMotion) =>
      bestMatch(m, [right!], "hinge", FORM_EXERCISES.hinge)!.match;
    expect(hinge(right!).percent).toBe(100);
    expect(hinge(straight).percent).toBeLessThan(82);
    expect(hinge(straight).focus).toContain("Soften your knees");
  });

  it("never says the heels stayed down, only that no lift was seen", () => {
    const [rep] = findReps(measureFrames(clip(1), 1));
    const heels = squatChecks(rep!).find((c) => c.key === "heels")!;
    expect(heels.value).toBe("no clear heel lift seen");
  });
});

/** Facing the camera: hips drop `deep` leg lengths, knees `width` times the feet at the bottom. */
function facing(width: number, deep = 0.45, n = 2, tail = 8): FormFrame[] {
  const frames: FormFrame[] = [];
  const push = (k: number) => {
    const pts: FormPoint[] = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.5,
      v: 0.9,
    }));
    const hip = 0.5 + 0.4 * deep * k;
    const feet = 0.2;
    const knees = feet * (0.7 + (width - 0.7) * k);
    for (const [i, w, y] of [
      [11, 0.2, hip - 0.25],
      [23, 0.12, hip],
      [25, knees, (hip + 0.9) / 2],
      [27, feet, 0.9],
    ] as const) {
      pts[i] = { x: 0.5 + w / 2, y, v: 0.9 };
      pts[i + 1] = { x: 0.5 - w / 2, y, v: 0.9 };
    }
    frames.push({ t: frames.length / 15, p: pts });
  };
  for (let r = 0; r < n; r++) {
    for (let i = 0; i < 8; i++) push(0);
    for (let i = 1; i <= 15; i++) push(i / 15);
    for (let i = 1; i <= 12; i++) push(1 - i / 12);
  }
  for (let i = 0; i < tail; i++) push(0);
  return frames;
}

describe("squat from the front", () => {
  it("tells knees over the feet from knees caving in", () => {
    expect(filmedFromSide(facing(1.15), 1)).toBe(false);
    const good = checkFrontSquat(facing(1.15), 1)!;
    expect(good.reps).toHaveLength(2);
    expect(good.level).toBe("good");
    expect(checkFrontSquat(facing(0.82), 1)!.level).toBe("borderline");
    const bad = checkFrontSquat(facing(0.56), 1)!;
    expect(bad.level).toBe("fix");
    expect(bad.reps[0]!.width).toBeLessThan(0.65);
  });

  it("counts knees that cross as narrow, not wide", () => {
    expect(checkFrontSquat(facing(-0.9), 1)!.level).toBe("fix");
  });

  it("says nothing when there is no full squat", () => {
    expect(checkFrontSquat(facing(1.1, 0.1), 1)).toBeNull();
    expect(checkFrontSquat([], 1)).toBeNull();
    expect(checkFrontSquat([{ t: 0, p: null }], 1)).toBeNull();
  });
});
