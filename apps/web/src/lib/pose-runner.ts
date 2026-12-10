"use client";
import type { FormFrame } from "@ck/core";

/**
 * Finds the 33 body points in a video, frame by frame, on the phone itself (MediaPipe Pose,
 * served from our own site: /mediapipe). The video never leaves the device.
 */
type Lm = { x: number; y: number; z?: number; visibility?: number };
type Landmarker = {
  detectForVideo(
    v: HTMLVideoElement,
    ts: number,
  ): { landmarks: Lm[][]; worldLandmarks?: Lm[][] };
};

let loading: Promise<Landmarker> | null = null;
let clock = 0; // MediaPipe wants ever-increasing timestamps across runs
/** Which model ended up running, for the "how we measured" panel. */
export let poseModel = "";

/**
 * The most accurate model ("heavy", 30 MB) on the phone's graphics chip; if the chip is not
 * available, the lighter "full" model on the processor (heavy would be too slow there).
 */
export function loadPose(): Promise<Landmarker> {
  if (!loading)
    loading = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const make = (delegate: "GPU" | "CPU", model: "heavy" | "full") =>
        PoseLandmarker.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: `/mediapipe/pose_landmarker_${model}.task`,
            delegate,
          },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      try {
        const lm = await make("GPU", "heavy");
        poseModel = "heavy (graphics chip)";
        return lm as unknown as Landmarker;
      } catch {
        const lm = await make("CPU", "full");
        poseModel = "full (processor)";
        return lm as unknown as Landmarker;
      }
    })().catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

type FrameCb = (cb: () => void) => number;

/**
 * Moves the video to `t` and waits until that picture is really on screen. iPhone Safari
 * often says "seeked" before the new picture is drawn, which used to give us the old frame.
 */
function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener("seeked", onSeeked);
      resolve();
    };
    const rvfc = (video as unknown as { requestVideoFrameCallback?: FrameCb })
      .requestVideoFrameCallback;
    const onSeeked = () => {
      if (rvfc) {
        // the new frame is presented on the next callback; don't wait forever for it
        rvfc.call(video, () => finish());
        setTimeout(finish, 250);
      } else requestAnimationFrame(() => requestAnimationFrame(finish));
    };
    video.addEventListener("seeked", onSeeked);
    video.currentTime = t;
    setTimeout(finish, 2000);
  });
}

/** Steps through [start, end] at `fps` frames a second. */
export async function trackVideo(
  video: HTMLVideoElement,
  opts: {
    start?: number;
    end?: number;
    fps?: number;
    onProgress?: (share: number) => void;
    signal?: { cancelled: boolean };
  } = {},
): Promise<FormFrame[]> {
  const pose = await loadPose();
  video.pause();
  const start = Math.max(0, opts.start ?? 0);
  const end = Math.min(video.duration || 0, opts.end ?? video.duration ?? 0);
  const step = 1 / (opts.fps ?? 20);
  const frames: FormFrame[] = [];
  const base = clock + 1000;
  for (let t = start; t <= end; t += step) {
    if (opts.signal?.cancelled) break;
    await seek(video, t);
    // real time between frames, so the model's own smoothing follows the movement
    clock = base + Math.round((t - start) * 1000);
    const res = pose.detectForVideo(video, clock);
    const lm = res.landmarks?.[0];
    const w = res.worldLandmarks?.[0];
    frames.push({
      t: Math.round((t - start) * 1000) / 1000,
      p: lm
        ? lm.map((q, i) => {
            const g = w?.[i];
            return {
              x: q.x,
              y: q.y,
              v: q.visibility ?? 0,
              ...(g ? { w: [g.x, g.y, g.z ?? 0] as [number, number, number] } : {}),
            };
          })
        : null,
    });
    opts.onProgress?.((t - start) / Math.max(0.001, end - start));
  }
  return frames;
}

/** The lines of the skeleton drawn over the video (shoulders, arms, torso, legs, feet). */
export const BONES: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [27, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
  [28, 32],
];
