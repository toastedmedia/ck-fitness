"use client";
import {
  FORM_EXERCISES,
  ghostAt,
  phaseAt,
  type CoachMotion,
  type FormExercise,
  type FormFrame,
  type FormMatch,
  type RepMotion,
} from "@ck/core";
import { calmFrames, closeColor, drawBody, drawGhost, nearestFrame } from "./form-draw";

/**
 * Makes the "Move like Chanveer" video to share (1080 x 1920), on the phone: her own set with
 * the coach's movement in gold, the match counting up rep by rep, and a CK end card. Nothing is
 * uploaded; the file only leaves the phone when she shares it herself.
 */
export interface FormVideoInput {
  url: string;
  frames: FormFrame[];
  aspect: number;
  exercise: FormExercise;
  motion: RepMotion[];
  coach: CoachMotion;
  match: FormMatch;
  /** Match of each rep, by rep number. */
  perRep: Record<number, number>;
}

const W = 1080;
const H = 1920;
const VIEW = 1330; // height of the video part
const NAVY = "#14213d";
const FONT = '"Cal Sans", system-ui, -apple-system, sans-serif';
const END = 2.8;
const MAX = 24;

export function formVideoType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    [
      "video/mp4;codecs=avc1.640028",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm",
    ].find((t) => MediaRecorder.isTypeSupported(t)) ?? null
  );
}

/** The part of the picture to show: portrait, around her body during the reps. */
function crop(input: FormVideoInput, vw: number, vh: number, from: number, to: number) {
  let x0 = 1;
  let x1 = 0;
  let y0 = 1;
  let y1 = 0;
  for (const f of input.frames) {
    if (!f.p || f.t < from || f.t > to) continue;
    for (const i of [0, 11, 12, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32]) {
      const q = f.p[i]!;
      if (q.v < 0.4) continue;
      x0 = Math.min(x0, q.x);
      x1 = Math.max(x1, q.x);
      y0 = Math.min(y0, q.y);
      y1 = Math.max(y1, q.y);
    }
  }
  if (x1 <= x0) [x0, x1, y0, y1] = [0, 1, 0, 1];
  const want = W / VIEW;
  let h = Math.max((y1 - y0) * vh * 1.35, ((x1 - x0) * vw * 1.25) / want);
  h = Math.min(h, vh, vw / want);
  const w = h * want;
  const cx = ((x0 + x1) / 2) * vw;
  const cy = ((y0 + y1) / 2) * vh - h * 0.03;
  return {
    x: Math.max(0, Math.min(vw - w, cx - w / 2)),
    y: Math.max(0, Math.min(vh - h, cy - h / 2)),
    w,
    h,
  };
}

function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size: number,
  color = "#fff",
  align: CanvasTextAlign = "left",
) {
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

function wrapped(
  ctx: CanvasRenderingContext2D,
  s: string,
  y: number,
  size: number,
  max: number,
) {
  ctx.font = `600 ${size}px ${FONT}`;
  const lines: string[] = [];
  for (const word of s.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && ctx.measureText(`${last} ${word}`).width <= max)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  lines.forEach((l, i) =>
    text(ctx, l, W / 2, y + i * size * 1.25, size, "#fff", "center"),
  );
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });

export async function makeFormVideo(
  input: FormVideoInput,
  onProgress: (share: number) => void,
  signal: { cancelled: boolean },
): Promise<Blob> {
  const type = formVideoType();
  const canvas = document.createElement("canvas");
  if (!type || !("captureStream" in canvas)) throw new Error("no recorder");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const [logo] = await Promise.all([
    loadImage("/apple-icon.png"),
    document.fonts?.load(`600 40px ${FONT}`).catch(() => null),
  ]);

  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = input.url;
  await new Promise<void>((ok, no) => {
    v.onloadeddata = () => ok();
    v.onerror = () => no(new Error("video"));
  });
  const reps = input.motion;
  const from = Math.max(0, reps[0]!.start - 0.6);
  const to = Math.min(v.duration, reps[reps.length - 1]!.end + 0.6, from + MAX);
  await new Promise<void>((ok) => {
    v.onseeked = () => ok();
    v.currentTime = from;
    setTimeout(ok, 1500);
  });

  const box = crop(input, v.videoWidth, v.videoHeight, from, to);
  const at = (x: number, y: number) => ({
    x: ((x * v.videoWidth - box.x) / box.w) * W,
    y: ((y * v.videoHeight - box.y) / box.h) * VIEW,
  });
  const info = FORM_EXERCISES[input.exercise];
  const calm = calmFrames(input.frames);
  let shown = 0;

  const draw = (t: number) => {
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, VIEW);
    ctx.clip();
    ctx.drawImage(v, box.x, box.y, box.w, box.h, 0, 0, W, VIEW);
    const g = ghostAt(input.frames, input.aspect, reps, input.coach, input.exercise, t);
    if (g) drawGhost(ctx, g, input.aspect, at, 9);
    const f = nearestFrame(calm, t);
    if (f) drawBody(ctx, f, at, 6);
    const top = ctx.createLinearGradient(0, 0, 0, 260);
    top.addColorStop(0, "rgba(10,17,35,.8)");
    top.addColorStop(1, "rgba(10,17,35,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, 260);
    const low = ctx.createLinearGradient(0, VIEW - 220, 0, VIEW);
    low.addColorStop(0, "rgba(20,33,61,0)");
    low.addColorStop(1, NAVY);
    ctx.fillStyle = low;
    ctx.fillRect(0, VIEW - 220, W, 221);
    ctx.restore();

    text(ctx, "Move like Chanveer", 60, 108, 62);
    text(ctx, info.name, 60, 164, 38, "#ffd666");
    // who is who
    ctx.fillStyle = "#fff";
    ctx.fillRect(W - 330, 84, 46, 8);
    text(ctx, "Me", W - 268, 100, 34);
    ctx.fillStyle = "#ffd666";
    ctx.fillRect(W - 330, 134, 46, 14);
    text(ctx, "Coach Chanveer", W - 268, 152, 26, "#ffd666");

    // the match so far: the average of the reps finished by now
    const done = reps.filter((r) => t >= r.end - 0.05);
    const live = done.length
      ? done.reduce((s, r) => s + (input.perRep[r.n] ?? 0), 0) / done.length
      : 0;
    const goal = done.length === reps.length ? input.match.percent : live;
    // The first number counts up only the last stretch, so it never looks like a low score.
    if (done.length && !shown) shown = Math.max(1, goal - 12);
    shown += (goal - shown) * 0.16;
    if (Math.abs(goal - shown) < 0.5) shown = goal;
    const y = VIEW + 130;
    if (done.length) {
      text(ctx, `${Math.round(shown)}%`, 60, y + 36, 170, closeColor(goal));
      text(ctx, "like Chanveer", 64, y + 104, 40, "#cbd5e1");
    } else {
      text(ctx, "Matching", 60, y - 10, 62);
      text(ctx, "with my coach’s own rep", 60, y + 46, 38, "#cbd5e1");
    }
    // rep chips
    const show = reps.slice(-6);
    const cols = show.length === 4 ? 2 : 3;
    const cw = 150;
    show.forEach((r, i) => {
      const col = i % cols;
      const x = W - 60 - (Math.min(cols, show.length) - col) * (cw + 14) + 14;
      const yy = VIEW + 26 + Math.floor(i / cols) * 122;
      const ended = t >= r.end - 0.05;
      const now = t >= r.start && !ended;
      round(ctx, x, yy, cw, 108, 24);
      ctx.fillStyle = now ? "rgba(255,214,102,.2)" : "rgba(255,255,255,.08)";
      ctx.fill();
      if (now) {
        ctx.strokeStyle = "#ffd666";
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      text(ctx, `Rep ${r.n}`, x + cw / 2, yy + 38, 26, "#cbd5e1", "center");
      const p = input.perRep[r.n] ?? 0;
      text(
        ctx,
        ended ? `${p}%` : "–",
        x + cw / 2,
        yy + 86,
        42,
        ended ? closeColor(p) : "#fff",
        "center",
      );
    });
    // the rep as a line: green where she moves like the coach
    const rep = reps.find((r) => t >= r.start - 0.6 && t <= r.end + 0.6);
    const ly = VIEW + 340;
    const n = input.match.timeline.length;
    const bw = (W - 120) / n;
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = rep && phaseAt(rep, t) >= i ? 1 : 0.28;
      ctx.fillStyle = closeColor(input.match.timeline[i]!);
      round(ctx, 60 + i * bw + 2, ly, bw - 4, 26, 6);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const cap = info.first.replace("on the ", "");
    const cap2 = info.second.replace("on the ", "");
    text(ctx, cap[0]!.toUpperCase() + cap.slice(1), 60, ly + 74, 28, "#94a3b8");
    text(
      ctx,
      info.peak[0]!.toUpperCase() + info.peak.slice(1),
      60 + bw * 12.5,
      ly + 74,
      28,
      "#94a3b8",
      "center",
    );
    text(
      ctx,
      cap2[0]!.toUpperCase() + cap2.slice(1),
      W - 60,
      ly + 74,
      28,
      "#94a3b8",
      "right",
    );
    text(ctx, "Chardikala Fitness", W / 2, H - 62, 34, "#cbd5e1", "center");
  };

  const endCard = (k: number) => {
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, W, H);
    const e = 1 - (1 - Math.min(1, k * 2.2)) ** 3;
    ctx.globalAlpha = e;
    if (logo) {
      ctx.save();
      round(ctx, W / 2 - 130, 300, 260, 260, 60);
      ctx.clip();
      ctx.drawImage(logo, W / 2 - 130, 300, 260, 260);
      ctx.restore();
    }
    text(ctx, "I move", W / 2, 720, 76, "#fff", "center");
    const p = Math.round(input.match.percent * e);
    text(ctx, `${p}%`, W / 2, 990, 290, closeColor(input.match.percent), "center");
    text(ctx, "like Coach Chanveer", W / 2, 1100, 76, "#fff", "center");
    text(ctx, info.name, W / 2, 1180, 44, "#ffd666", "center");
    wrapped(ctx, "How close are you?", 1400, 70, 900);
    text(ctx, "Chardikala Fitness", W / 2, 1640, 52, "#ffd666", "center");
    text(ctx, "chardikalafitness.com", W / 2, 1705, 40, "#cbd5e1", "center");
    ctx.globalAlpha = 1;
  };

  draw(from);
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: 8_000_000,
  });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise<void>((ok) => (rec.onstop = () => ok()));
  const total = to - from + END;
  rec.start(500);
  try {
    await v.play();
    await new Promise<void>((ok) => {
      const started = performance.now();
      const step = () => {
        const t = v.currentTime;
        // The last line guards against a video that stalls and never reaches the end.
        if (signal.cancelled || t >= to || v.ended) return ok();
        if (performance.now() - started > (to - from) * 1000 * 3 + 5000) return ok();
        draw(t);
        onProgress((t - from) / total);
        requestAnimationFrame(step);
      };
      step();
    });
    v.pause();
    if (!signal.cancelled)
      await new Promise<void>((ok) => {
        const t0 = performance.now();
        const step = () => {
          const s = (performance.now() - t0) / 1000;
          if (s >= END || signal.cancelled) return ok();
          endCard(s / END);
          onProgress((to - from + s) / total);
          requestAnimationFrame(step);
        };
        step();
      });
  } finally {
    if (rec.state !== "inactive") rec.stop();
    await stopped;
    stream.getTracks().forEach((x) => x.stop());
    v.removeAttribute("src");
    v.load();
  }
  if (signal.cancelled) throw new Error("cancelled");
  return new Blob(parts, { type: type.split(";")[0] });
}
