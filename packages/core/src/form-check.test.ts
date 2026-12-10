import { describe, expect, it } from "vitest";
import {
  analyzeSquat,
  compareToReference,
  findReps,
  jointAngle,
  measureFrames,
  pickSide,
  repScore,
  squatChecks,
  type FormFrame,
  type FormPoint,
} from "./form-check";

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
    const good = analyzeSquat(clip(3), 1);
    expect(good.reps).toHaveLength(3);
    expect(good.average).toBeGreaterThanOrEqual(90);
    const bad = analyzeSquat(clip(3, 0.6, 0.6, { shin: 20, thigh: 45, torso: 50 }), 1);
    expect(bad.reps.length).toBeGreaterThan(0);
    expect(bad.average).toBeLessThan(good.average);
    const checks = bad.reps[0]!.checks;
    expect(checks.find((c) => c.key === "depth")!.level).toBe("fix");
    expect(checks.find((c) => c.key === "lowering")!.level).toBe("fix");
  });

  it("gives a stick figure scaled to leg length, toes to the right", () => {
    const a = analyzeSquat(clip(2), 1);
    expect(a.pose).not.toBeNull();
    expect(a.pose!.ankle).toEqual({ x: 0, y: 0 });
    expect(a.pose!.toe.x).toBeGreaterThan(0);
  });

  it("compares her reps with the coach's", () => {
    const reps = findReps(measureFrames(clip(3), 1));
    const same = compareToReference(reps, {
      thighBottom: 5,
      torsoBottom: 35,
      downSec: reps[0]!.downSec,
      upSec: reps[0]!.upSec,
    });
    expect(same.percent).toBeGreaterThanOrEqual(95);
    expect(same.items.every((i) => i.close)).toBe(true);
    const far = compareToReference(reps, {
      thighBottom: -10,
      torsoBottom: 20,
      downSec: 3,
      upSec: 1,
    });
    expect(far.percent).toBeLessThan(same.percent);
    expect(far.items[0]!.diff).toContain("higher");
  });

  it("lowers the score for lifted heels", () => {
    const rep = findReps(measureFrames(clip(1), 1))[0]!;
    expect(repScore(squatChecks({ ...rep, heelLiftMax: 0.3 }))).toBeLessThan(
      repScore(squatChecks(rep)),
    );
  });
});
