"use client";
import type { FormFrame } from "@ck/core";

/**
 * Finds the 33 body points in a video, frame by frame, on the phone itself (MediaPipe Pose,
 * served from our own site: /mediapipe). The video never leaves the device.
 */
type Landmarker = {
  detectForVideo(
    v: HTMLVideoElement,
    ts: number,
  ): { landmarks: { x: number; y: number; visibility?: number }[][] };
};

let loading: Promise<Landmarker> | null = null;
let clock = 0; // MediaPipe wants ever-increasing timestamps across runs

export function loadPose(): Promise<Landmarker> {
  if (!loading)
    loading = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const make = (delegate: "GPU" | "CPU") =>
        PoseLandmarker.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: "/mediapipe/pose_landmarker_full.task",
            delegate,
          },
          runningMode: "VIDEO",
          numPoses: 1,
        });
      try {
        return (await make("GPU")) as unknown as Landmarker;
      } catch {
        return (await make("CPU")) as unknown as Landmarker;
      }
    })().catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener("seeked", done);
      resolve();
    };
    video.addEventListener("seeked", done);
    video.currentTime = t;
    // Some browsers skip "seeked" when already there.
    setTimeout(done, 1500);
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
  const step = 1 / (opts.fps ?? 15);
  const frames: FormFrame[] = [];
  for (let t = start; t <= end; t += step) {
    if (opts.signal?.cancelled) break;
    await seek(video, t);
    clock += 50;
    const res = pose.detectForVideo(video, clock);
    const lm = res.landmarks?.[0];
    frames.push({
      t: Math.round((t - start) * 1000) / 1000,
      p: lm ? lm.map((q) => ({ x: q.x, y: q.y, v: q.visibility ?? 0 })) : null,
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
