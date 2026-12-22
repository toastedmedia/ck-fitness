"use client";
import type { FormFrame, GhostPose } from "@ck/core";
import { BONES } from "./pose-runner";

/** Places a point of the picture (0-1 across, 0-1 down) on the canvas. */
export type Place = (x: number, y: number) => { x: number; y: number };

/** Her own skeleton: thin white lines. */
export function drawBody(
  ctx: CanvasRenderingContext2D,
  frame: FormFrame,
  at: Place,
  size: number,
) {
  if (!frame.p) return;
  const p = frame.p;
  const seen = (i: number) => (p[i]?.v ?? 0) >= 0.4;
  ctx.save();
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = size * 1.5;
  ctx.strokeStyle = "rgba(255,255,255,.95)";
  ctx.lineWidth = size;
  for (const [a, b] of BONES) {
    if (!seen(a) || !seen(b)) continue;
    const A = at(p[a]!.x, p[a]!.y);
    const B = at(p[b]!.x, p[b]!.y);
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(B.x, B.y);
    ctx.stroke();
  }
  ctx.fillStyle = "#fff";
  for (const i of [11, 12, 23, 24, 25, 26, 27, 28]) {
    if (!seen(i)) continue;
    const A = at(p[i]!.x, p[i]!.y);
    ctx.beginPath();
    ctx.arc(A.x, A.y, size * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Coach Chanveer's movement on her body: a soft gold figure. x of the pose is in picture heights. */
export function drawGhost(
  ctx: CanvasRenderingContext2D,
  g: GhostPose,
  aspect: number,
  at: Place,
  size: number,
) {
  const P = (q: { x: number; y: number }) => at(q.x / aspect, q.y);
  const line = (pts: { x: number; y: number }[], w: number, style: string) => {
    ctx.beginPath();
    pts.map(P).forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.lineWidth = w;
    ctx.strokeStyle = style;
    ctx.stroke();
  };
  const body = [g.ankle, g.knee, g.hip, g.shoulder];
  const back = g.backKnee && g.backAnkle ? [g.hip, g.backKnee, g.backAnkle] : null;
  const c = P(g.shoulder);
  const h = P(g.head);
  const r = Math.hypot(P({ x: g.head.x + g.headSize, y: g.head.y }).x - h.x, 0);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, g.strength));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (back) line(back, size * 5, "rgba(232,185,60,.28)");
  line(body, size * 7, "rgba(232,185,60,.42)");
  if (back) line(back, size * 1.2, "rgba(255,214,102,.75)");
  line(body, size * 1.6, "#ffd666");
  ctx.strokeStyle = "#ffd666";
  ctx.lineWidth = size * 1.2;
  ctx.beginPath();
  // Outline only, so her face stays clear.
  ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#ffd666";
  for (const q of [...body.map(P), c]) {
    ctx.beginPath();
    ctx.arc(q.x, q.y, size * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** For drawing only: the middle of 5 frames for each point, so single glitches do not flicker. */
export function calmFrames(frames: FormFrame[]): FormFrame[] {
  const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;
  return frames.map((f, i) => {
    if (!f.p) return f;
    const near = frames.slice(Math.max(0, i - 2), i + 3).filter((n) => n.p);
    return {
      t: f.t,
      p: f.p.map((q, k) => ({
        ...q,
        x: mid(near.map((n) => n.p![k]!.x)),
        y: mid(near.map((n) => n.p![k]!.y)),
      })),
    };
  });
}

/** The tracked frame nearest to a moment, or null when there is none close by. */
export function nearestFrame(frames: FormFrame[], t: number): FormFrame | null {
  let best: FormFrame | null = null;
  for (const f of frames) if (!best || Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
  return best?.p && Math.abs(best.t - t) < 0.2 ? best : null;
}

export const closeColor = (x: number) =>
  x >= 85 ? "#4ade80" : x >= 65 ? "#ffd666" : "#fb923c";
