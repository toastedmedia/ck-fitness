"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FORM_EXERCISES,
  FORM_EXERCISE_KEYS,
  analyzeForm,
  averageMotion,
  bestMatch,
  checkFrontSquat,
  detectExercise,
  filmedFromSide,
  ghostAt,
  type CoachMotion,
  type FormAnalysis,
  type FormExercise,
  type FormFrame,
  type FormMatch,
  type FormReference,
  type FrontCheck,
} from "@ck/core";
import { Button, Card, Cap } from "@/components/app/ui";
import {
  calmFrames,
  closeColor,
  drawBody,
  drawGhost,
  nearestFrame,
} from "@/lib/form-draw";
import { formVideoType, makeFormVideo } from "@/lib/form-video";
import { loadPose, poseModel, trackVideo } from "@/lib/pose-runner";
import {
  resetReferenceAction,
  saveReferenceAction,
} from "@/app/(app)/form-check/actions";
import type { FormReport } from "@/app/api/form-check/report/route";

type Lesson = { id: string; title: string };
type References = Record<FormExercise, FormReference>;
type Stage =
  | { k: "start" }
  | { k: "camera" }
  | { k: "loaded"; url: string; tap?: boolean }
  | { k: "working"; url: string; share: number; note: string }
  | { k: "done"; url: string; frames: FormFrame[]; aspect: number; a: FormAnalysis }
  | { k: "front"; url: string; frames: FormFrame[]; front: FrontCheck }
  | { k: "error"; msg: string };

/** Longest set we take, filmed here or chosen from her photos. */
const MAX_SEC = 30;
const HISTORY_KEY = "ck-form-history";
type HistoryItem = {
  at: string;
  /** Missing on checks from before 2026-12-22: those were squats. */
  exercise?: FormExercise;
  score: number;
  match: number | null;
  reps: number;
};

const levelTone = {
  good: "bg-success-soft text-success",
  borderline: "bg-[#f6efd6] text-[#6f5712]",
  fix: "bg-[#fde8e8] text-danger",
  note: "bg-page text-muted",
} as const;
const levelWord = {
  good: "on target",
  borderline: "borderline",
  fix: "fix",
  note: "note",
};

/** How close her set is to the coach: the average rep, each rep, and the coach's style used. */
function compare(a: FormAnalysis, ref: FormReference) {
  const mine = averageMotion(a.motion);
  const info = FORM_EXERCISES[a.exercise];
  const best = mine && bestMatch(mine, ref.motions, a.exercise, info);
  if (!best) return null;
  const perRep: Record<number, number> = {};
  for (const m of a.motion)
    perRep[m.n] = bestMatch(m, [best.coach], a.exercise, info)!.match.percent;
  return { ...best, perRep };
}
type Comparison = NonNullable<ReturnType<typeof compare>>;

export function FormCheck({
  references,
  lessons,
  firstName,
  owner = false,
}: {
  references: References;
  lessons: Lesson[];
  firstName: string;
  /** Only an owner can change the coach's reference movement. */
  owner?: boolean;
}) {
  const [tab, setTab] = useState<"check" | "reference">("check");
  const [ex, setEx] = useState<FormExercise>("squat");
  if (tab === "check")
    return (
      <div className="space-y-4">
        <MemberCheck references={references} firstName={firstName} />
        {owner && (
          <button
            onClick={() => setTab("reference")}
            className="min-h-11 text-xs font-bold text-brand underline"
          >
            Owner: change Chanveer&apos;s reference
          </button>
        )}
      </div>
    );
  return (
    <div className="space-y-4">
      <ExerciseChips value={ex} onPick={setEx} />
      <ReferenceSetup
        key={ex}
        exercise={ex}
        reference={references[ex]}
        lessons={lessons}
      />
      <button
        onClick={() => setTab("check")}
        className="min-h-11 text-xs font-bold text-brand underline"
      >
        Back to the check
      </button>
    </div>
  );
}

function ExerciseChips({
  value,
  onPick,
}: {
  value: FormExercise;
  onPick: (x: FormExercise) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Exercise">
      {FORM_EXERCISE_KEYS.map((k) => (
        <button
          key={k}
          onClick={() => onPick(k)}
          aria-pressed={value === k}
          className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-bold ${value === k ? "bg-brand text-on-brand" : "border border-line text-brand"}`}
        >
          {FORM_EXERCISES[k].name}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ member flow */

function MemberCheck({
  references,
  firstName,
}: {
  references: References;
  firstName: string;
}) {
  const [stage, setStage] = useState<Stage>({ k: "start" });
  const [change, setChange] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cancel = useRef({ cancelled: false });
  const started = useRef<string | null>(null);
  const done = stage.k === "done" ? stage : null;
  const comparison = useMemo(
    () => (done ? compare(done.a, references[done.a.exercise]) : null),
    [done, references],
  );

  useEffect(() => {
    // The camera is only allowed when this page was opened by a full load (its own
    // Permissions-Policy header), not when the app slid here from another page.
    const nav = performance.getEntriesByType("navigation")[0];
    if (nav && new URL(nav.name).pathname !== location.pathname) {
      location.replace(location.href);
      return;
    }
    // Start loading the body tracker early, while she sets up the phone.
    loadPose().catch(() => {});
    // On a phone the camera opens straight away.
    if (matchMedia("(pointer: coarse)").matches) setStage({ k: "camera" });
    // Stop the tracker when she leaves.
    return () => void (cancel.current.cancelled = true);
  }, []);

  const old = useRef<string | null>(null);
  const pick = (file: File | Blob) => {
    if (old.current) URL.revokeObjectURL(old.current);
    old.current = URL.createObjectURL(file);
    setChange(false);
    setStage({ k: "loaded", url: old.current });
  };
  const again = () => setStage({ k: "start" });

  const analyse = useCallback(async (url: string) => {
    const v = videoRef.current;
    if (!v) return;
    cancel.current = { cancelled: false };
    const signal = cancel.current;
    try {
      const length = await ready(v);
      // Half a second of grace: phones round the length of a 30-second clip up.
      if (length > MAX_SEC + 0.9) {
        setStage({
          k: "error",
          msg: `That video is ${Math.round(length)} seconds long. The limit is ${MAX_SEC} seconds: trim it in Photos, or film 3 to 5 reps here.`,
        });
        return;
      }
      setStage({ k: "working", url, share: 0, note: "Loading the body tracker…" });
      await loadPose();
      const frames = await trackVideo(v, {
        end: length,
        fps: length <= 20 ? 20 : 15,
        signal,
        onProgress: (share) =>
          setStage({
            k: "working",
            url,
            share,
            note: "Finding your body in each frame…",
          }),
      });
      if (signal.cancelled) return;
      const aspect = v.videoWidth / v.videoHeight || 9 / 16;
      const seen = frames.length ? frames.filter((f) => f.p).length / frames.length : 0;
      const exercise = detectExercise(frames, aspect);
      if (!exercise || seen < 0.5) {
        setStage({
          k: "error",
          msg: "We could not see your whole body in most of the video. Film side-on, 2 to 3 metres away, head to feet in the frame, in good light.",
        });
        return;
      }
      if (!filmedFromSide(frames, aspect, exercise)) {
        // From the front only one thing can be judged: a squat's knees.
        const front = exercise === "squat" ? checkFrontSquat(frames, aspect) : null;
        setStage(
          front
            ? { k: "front", url, frames, front }
            : {
                k: "error",
                msg: "This looks filmed from the front, and we did not see a full squat. From the front we only check your knees in a squat. For everything else, turn so the camera sees your side, then try again.",
              },
        );
        return;
      }
      let a = analyzeForm(frames, aspect, exercise);
      // A very short lunge clip can look like a split squat, and the other way round.
      if (!a.motion.length && (exercise === "lunge" || exercise === "split"))
        a = analyzeForm(frames, aspect, exercise === "lunge" ? "split" : "lunge");
      if (!a.motion.length) {
        setStage({
          k: "error",
          msg: `We saw you, but no full rep. Each rep needs its start and its end in the video, so film 3 to 5 in a row. For now we can check: ${FORM_EXERCISE_KEYS.map((k) => FORM_EXERCISES[k].plural).join(", ")}.`,
        });
        return;
      }
      setStage({ k: "done", url, frames, aspect, a });
    } catch (e) {
      if (signal.cancelled) return;
      if (e instanceof Error && e.message === "tap") {
        // This phone only loads a video after a tap (for example in Low Power Mode).
        setStage({ k: "loaded", url, tap: true });
        return;
      }
      console.error(e);
      setStage({
        k: "error",
        msg: "The body tracker could not start on this phone. Please try again.",
      });
    }
  }, []);

  // Checking starts by itself as soon as there is a video.
  useEffect(() => {
    if (stage.k !== "loaded" || stage.tap || started.current === stage.url) return;
    started.current = stage.url;
    void analyse(stage.url);
  }, [stage, analyse]);

  /** She says it was another exercise: same video, no new tracking. */
  function correct(k: FormExercise) {
    if (!done) return;
    const a = analyzeForm(done.frames, done.aspect, k);
    setChange(false);
    if (a.motion.length) setStage({ ...done, a });
  }

  const url = "url" in stage ? stage.url : null;

  return (
    <div className="space-y-4">
      {stage.k === "start" && (
        <Card>
          <Cap>Film 3 to 5 reps, side-on</Cap>
          <p className="mt-2 text-sm">
            Squat, lunge, split squat, hip hinge or glute bridge. We work out which one it
            is. Up to {MAX_SEC} seconds, head to feet in the picture. Want your knees
            checked? Film a second set of squats facing the camera.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => setStage({ k: "camera" })}>Open the camera</Button>
            <PickVideo
              onPick={pick}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
            />
          </div>
        </Card>
      )}

      {stage.k === "camera" && <Recorder onDone={pick} onCancel={again} />}

      {stage.k === "error" && (
        <Card>
          <p className="text-sm font-semibold text-danger">{stage.msg}</p>
          <Button className="mt-3" onClick={again}>
            Try again
          </Button>
        </Card>
      )}

      {done && (
        <Card>
          <div className="flex items-center justify-between gap-3">
            <div>
              <Cap>We saw</Cap>
              <p className="text-lg font-bold text-brand">
                {FORM_EXERCISES[done.a.exercise].name}
              </p>
              {comparison && (
                <p className="text-sm font-bold text-[#8a6a12]">
                  {comparison.match.percent}% like Chanveer
                </p>
              )}
            </div>
            <button
              className="min-h-11 text-xs font-bold text-brand underline"
              aria-expanded={change}
              onClick={() => setChange((x) => !x)}
            >
              Not right?
            </button>
          </div>
          {done.a.exercise === "hinge" && !change && (
            <p className="mt-2 text-sm">
              Was this meant to be a squat? Then you folded forward instead of sitting
              down.{" "}
              <button
                className="min-h-11 font-bold text-brand underline"
                onClick={() => correct("squat")}
              >
                Check it as a squat
              </button>
            </p>
          )}
          {change && (
            <div className="mt-2">
              <ExerciseChips value={done.a.exercise} onPick={correct} />
            </div>
          )}
        </Card>
      )}

      {url && (
        <SkeletonVideo
          videoRef={videoRef}
          url={url}
          frames={done?.frames ?? (stage.k === "front" ? stage.frames : null)}
          front={stage.k === "front"}
          a={done?.a ?? null}
          coach={comparison?.coach ?? null}
        />
      )}

      {stage.k === "loaded" &&
        (stage.tap ? (
          <Button onClick={() => analyse(stage.url)}>Check my form</Button>
        ) : (
          <p className="text-sm font-semibold text-brand">Opening your video…</p>
        ))}

      {stage.k === "working" && (
        <Card>
          <p className="text-sm font-semibold text-brand">{stage.note}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-page">
            <div
              className="h-full bg-accent transition-all"
              style={{ width: `${Math.round(stage.share * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-muted">
            This happens on your phone. A 15-second clip takes about a minute; keep this
            screen open.
          </p>
        </Card>
      )}

      {stage.k === "front" && (
        <FrontResult front={stage.front} onAgain={() => setStage({ k: "camera" })} />
      )}

      {done && comparison && (
        <ShareVideo
          key={`${done.url}-${done.a.exercise}`}
          url={done.url}
          frames={done.frames}
          aspect={done.aspect}
          a={done.a}
          c={comparison}
        />
      )}

      {done && (
        <Results
          a={done.a}
          comparison={comparison}
          reference={references[done.a.exercise]}
          firstName={firstName}
          onAgain={() => setStage({ k: "camera" })}
        />
      )}
    </div>
  );
}

function PickVideo({
  onPick,
  className,
}: {
  onPick: (f: File) => void;
  className: string;
}) {
  return (
    <label className={className}>
      Choose a video
      <input
        type="file"
        accept="video/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
    </label>
  );
}

/** Waits until the video can be read and gives its length in seconds. */
async function ready(v: HTMLVideoElement): Promise<number> {
  if (v.readyState < 2)
    await new Promise<void>((resolve, reject) => {
      const wait = setTimeout(() => reject(new Error("tap")), 8000);
      const end = (f: () => void) => () => {
        clearTimeout(wait);
        f();
      };
      v.addEventListener("loadeddata", end(resolve), { once: true });
      v.addEventListener(
        "error",
        end(() => reject(new Error("video"))),
        { once: true },
      );
      v.load();
      // Some phones only load the pictures once a muted video plays.
      v.play()
        .then(() => v.pause())
        .catch(() => {});
    });
  if (Number.isFinite(v.duration)) return v.duration;
  // A clip recorded in the browser may not know its own length until it is read to the end.
  await new Promise<void>((resolve) => {
    const known = () => {
      if (!Number.isFinite(v.duration)) return;
      v.removeEventListener("durationchange", known);
      resolve();
    };
    v.addEventListener("durationchange", known);
    v.currentTime = 1e7;
    setTimeout(resolve, 4000);
  });
  const length = Number.isFinite(v.duration) ? v.duration : v.currentTime;
  v.currentTime = 0;
  return length;
}

/** A short beep, so she can follow the countdown without looking at the phone. */
function beeper() {
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
  } catch {}
  return {
    beep(high = false) {
      if (!ctx) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = high ? 1100 : 740;
      g.gain.setValueAtTime(0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (high ? 0.5 : 0.2));
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.5);
    },
    close: () => void ctx?.close().catch(() => {}),
  };
}

/* Full-screen camera, video only (no microphone): countdown, then up to 30 seconds. */
function Recorder({
  onDone,
  onCancel,
}: {
  onDone: (b: Blob) => void;
  onCancel: () => void;
}) {
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const sound = useRef<ReturnType<typeof beeper> | null>(null);
  const left = useRef(false);
  const [state, setState] = useState<"starting" | "ready" | "count" | "rec" | "error">(
    "starting",
  );
  const [n, setN] = useState(0);
  // The front camera first: she sees herself and the countdown when she films alone.
  const [facing, setFacing] = useState<"environment" | "user">("user");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (typeof MediaRecorder === "undefined") throw new Error("no recorder");
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (preview.current) {
          preview.current.srcObject = s;
          await preview.current.play().catch(() => {});
        }
        if (live) setState("ready");
      } catch {
        if (live) setState("error");
      }
    })();
    return () => {
      live = false;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  // Closing the camera throws the recording away.
  useEffect(() => {
    left.current = false;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = scroll;
      left.current = true;
      if (timer.current) clearInterval(timer.current);
      if (rec.current?.state === "recording") rec.current.stop();
      sound.current?.close();
    };
  }, []);

  function begin() {
    sound.current ??= beeper();
    setState("count");
    let c = 8;
    setN(c);
    timer.current = setInterval(() => {
      c -= 1;
      setN(c);
      if (c > 0 && c <= 3) sound.current?.beep();
      if (c <= 0) {
        if (timer.current) clearInterval(timer.current);
        sound.current?.beep(true);
        record();
      }
    }, 1000);
  }

  function record() {
    const s = stream.current;
    if (!s) return;
    const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    const r = new MediaRecorder(s, {
      ...(type ? { mimeType: type } : {}),
      videoBitsPerSecond: 6_000_000,
    });
    const parts: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = () => {
      s.getTracks().forEach((t) => t.stop());
      if (!left.current)
        onDone(new Blob(parts, { type: r.mimeType || type || "video/mp4" }));
    };
    rec.current = r;
    r.start(250);
    setState("rec");
    let more = MAX_SEC;
    setN(more);
    timer.current = setInterval(() => {
      more -= 1;
      setN(more);
      if (more <= 0) stop();
    }, 1000);
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    sound.current?.beep(true);
    if (rec.current?.state === "recording") rec.current.stop();
  }

  const small =
    "inline-flex min-h-11 min-w-20 cursor-pointer items-center justify-center rounded-full bg-black/50 px-4 text-xs font-bold text-white";
  // On the body, over the tab bar: the page itself moves with an animation.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Film your set"
      className="fixed inset-0 z-[70] flex flex-col bg-black text-white"
    >
      <video
        ref={preview}
        playsInline
        muted
        className={`absolute inset-0 size-full object-contain ${facing === "user" ? "-scale-x-100" : ""}`}
      />
      <div className="relative flex items-start justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent p-4 pt-[calc(1rem+env(safe-area-inset-top))]">
        <p className="text-sm font-semibold">
          {state === "rec"
            ? "Do 3 to 5 reps"
            : "Turn side-on. Head to feet in the picture."}
        </p>
        <button className={small} onClick={onCancel}>
          Close
        </button>
      </div>
      <div className="relative grid flex-1 place-items-center">
        {state === "count" && (
          <p className="text-center font-bold" aria-live="assertive">
            <span className="block text-[8rem] leading-none drop-shadow-lg">{n}</span>
            Get in place
          </p>
        )}
        {state === "starting" && <p className="text-sm">Opening the camera…</p>}
        {state === "error" && (
          <p className="mx-6 rounded-card bg-black/70 p-4 text-center text-sm">
            The camera did not open. Allow the camera for this app in your phone&apos;s
            Settings, or choose a video you already filmed.
          </p>
        )}
      </div>
      <div className="relative flex items-center justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {state === "ready" || state === "error" ? (
          <PickVideo onPick={onDone} className={small} />
        ) : (
          <span className="min-w-20" />
        )}
        {state === "rec" ? (
          <button
            onClick={stop}
            aria-label="Stop and check my form"
            className="grid size-20 place-items-center rounded-full border-4 border-white bg-danger text-2xl font-bold"
          >
            {n}
          </button>
        ) : (
          <button
            onClick={begin}
            disabled={state !== "ready"}
            aria-label="Start recording"
            className="grid size-20 place-items-center rounded-full border-4 border-white disabled:opacity-40"
          >
            <span className="size-14 rounded-full bg-[#ff3b30]" />
          </button>
        )}
        {state === "ready" ? (
          <button
            className={small}
            onClick={() => {
              setState("starting");
              setFacing((f) => (f === "environment" ? "user" : "environment"));
            }}
          >
            Flip
          </button>
        ) : (
          <span className="min-w-20 text-center text-xs">
            {state === "rec" ? "Tap to stop" : ""}
          </span>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* Her video with her own lines in white and Chanveer's movement in gold, while it plays. */
function SkeletonVideo({
  videoRef,
  url,
  frames,
  a,
  coach = null,
  front = false,
  crossOrigin,
  start = 0,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  url: string;
  frames: FormFrame[] | null;
  a?: FormAnalysis | null;
  coach?: CoachMotion | null;
  /** Filmed from the front: her own lines only, no gold figure. */
  front?: boolean;
  crossOrigin?: boolean;
  start?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ghost, setGhost] = useState(true);
  const [slow, setSlow] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const own = Boolean(frames && (coach || front));

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = slow ? 0.4 : 1;
  }, [slow, videoRef]);

  // Her result starts playing by itself, in a loop, with nothing covering the picture.
  useEffect(() => {
    const v = videoRef.current;
    if (!own || !v) return;
    v.loop = true;
    v.currentTime = a?.motion[0]?.start ?? 0;
    v.play().catch(() => {});
    return () => {
      v.loop = false;
    };
    // Only when a result arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, frames]);

  const toggle = () => {
    const v = videoRef.current;
    if (v) void (v.paused ? v.play().catch(() => {}) : v.pause());
  };

  useEffect(() => {
    if (!frames) return;
    let raf = 0;
    const calm = calmFrames(frames);
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const v = videoRef.current;
      const c = canvas.current;
      if (!v || !c) return;
      const r = v.getBoundingClientRect();
      const k = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round(r.width * k);
      const ch = Math.round(r.height * k);
      if (c.width !== cw) c.width = cw;
      if (c.height !== ch) c.height = ch;
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, cw, ch);
      const t = v.currentTime - start;
      // object-contain: where the picture sits inside the element
      const vw = v.videoWidth || 1;
      const vh = v.videoHeight || 1;
      const s = Math.min(cw / vw, ch / vh);
      const ox = (cw - vw * s) / 2;
      const oy = (ch - vh * s) / 2;
      const place = (x: number, y: number) => ({
        x: ox + x * vw * s,
        y: oy + y * vh * s,
      });
      if (a && coach && ghost) {
        const g = ghostAt(frames, vw / vh, a.motion, coach, a.exercise, t);
        if (g) {
          drawGhost(ctx, g, vw / vh, place, 3 * k);
          // Her name on a dark tag, readable on a bright sky too.
          const h = place((g.head.x + g.headSize * 1.3) / (vw / vh), g.head.y);
          ctx.save();
          ctx.globalAlpha = Math.max(0, g.strength);
          ctx.font = `700 ${11 * k}px system-ui, sans-serif`;
          const wide = ctx.measureText("Chanveer").width + 12 * k;
          const left = h.x + wide > cw ? h.x - wide - 40 * k : h.x;
          ctx.fillStyle = "rgba(20,21,46,.85)";
          ctx.beginPath();
          ctx.roundRect(left, h.y - 9 * k, wide, 18 * k, 9 * k);
          ctx.fill();
          ctx.fillStyle = "#ffd666";
          ctx.textBaseline = "middle";
          ctx.fillText("Chanveer", left + 6 * k, h.y + 0.5 * k);
          ctx.restore();
        }
      }
      const f = nearestFrame(calm, t);
      if (f) drawBody(ctx, f, place, 2 * k);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [frames, a, coach, ghost, videoRef, start]);

  const chip =
    "min-h-10 rounded-full border border-line px-3 text-xs font-bold text-brand";
  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-card bg-black">
        <video
          ref={videoRef}
          src={url}
          crossOrigin={crossOrigin ? "anonymous" : undefined}
          playsInline
          muted
          controls={crossOrigin}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
          onClick={own ? toggle : undefined}
          preload="auto"
          className="max-h-[70vh] w-full object-contain"
        />
        {frames && (
          <canvas
            ref={canvas}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        )}
      </div>
      {own && (
        <>
          <div className="flex items-center gap-3">
            <button className={chip} onClick={toggle}>
              {playing ? "Pause" : "Play"}
            </button>
            <input
              type="range"
              aria-label="Move through the video"
              className="min-h-10 flex-1 accent-[#1b1c3a]"
              min={0}
              max={frames![frames!.length - 1]?.t || 1}
              step={0.05}
              value={at}
              onChange={(e) => {
                const v = videoRef.current;
                if (!v) return;
                v.pause();
                v.currentTime = Number(e.target.value);
                setAt(Number(e.target.value));
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              className={chip}
              aria-pressed={slow}
              onClick={() => setSlow((x) => !x)}
            >
              {slow ? "Normal speed" : "Slow motion"}
            </button>
            {!front && (
              <button
                className={chip}
                aria-pressed={ghost}
                onClick={() => setGhost((x) => !x)}
              >
                {ghost ? "Hide Chanveer" : "Show Chanveer"}
              </button>
            )}
          </div>
          {!front && (
            <p className="text-xs text-muted">
              <b className="text-[#8a6a12]">The gold figure is Coach Chanveer</b> doing
              the same rep, placed on your body. White is you. The closer gold and white
              are, the better you match.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* Makes the video to share, on the phone. Nothing is sent anywhere unless she shares it. */
function ShareVideo({
  url,
  frames,
  aspect,
  a,
  c,
}: {
  url: string;
  frames: FormFrame[];
  aspect: number;
  a: FormAnalysis;
  c: Comparison;
}) {
  const [share, setShare] = useState<number | null>(null);
  const [file, setFile] = useState<{ f: File; url: string } | null>(null);
  const [err, setErr] = useState("");
  const [can, setCan] = useState(false);
  const signal = useRef({ cancelled: false });
  const made = useRef<string | null>(null);

  useEffect(() => {
    setCan(formVideoType() !== null);
    return () => {
      signal.current.cancelled = true;
      if (made.current) URL.revokeObjectURL(made.current);
    };
  }, []);
  if (!can) return null;

  async function make() {
    setErr("");
    setShare(0);
    signal.current = { cancelled: false };
    try {
      const blob = await makeFormVideo(
        {
          url,
          frames,
          aspect,
          exercise: a.exercise,
          motion: a.motion,
          coach: c.coach,
          match: c.match,
          perRep: c.perRep,
        },
        setShare,
        signal.current,
      );
      const ext = blob.type.includes("mp4") ? "mp4" : "webm";
      const f = new File([blob], `move-like-chanveer-${a.exercise}.${ext}`, {
        type: blob.type,
      });
      made.current = URL.createObjectURL(blob);
      setFile({ f, url: made.current });
    } catch (e) {
      if (!signal.current.cancelled) {
        console.error(e);
        setErr("The video could not be made on this phone.");
      }
    } finally {
      setShare(null);
    }
  }

  async function send() {
    if (!file) return;
    if (navigator.canShare?.({ files: [file.f] })) {
      // Closing the share sheet is not an error.
      await navigator.share({ files: [file.f] }).catch(() => {});
      return;
    }
    const l = document.createElement("a");
    l.href = file.url;
    l.download = file.f.name;
    l.click();
  }

  return (
    <Card>
      <Cap>Share it</Cap>
      {file ? (
        <>
          <video
            src={file.url}
            playsInline
            muted
            loop
            controls
            autoPlay
            className="mx-auto mt-2 max-h-[60vh] rounded-card bg-black"
          />
          <Button className="mt-3" onClick={send}>
            Share or save
          </Button>
        </>
      ) : share !== null ? (
        <>
          <p className="mt-2 text-sm font-semibold text-brand">
            Making your video… {Math.round(share * 100)}%
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-page">
            <div className="h-full bg-accent" style={{ width: `${share * 100}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-muted">
            It plays through once while it records. Keep this screen open.
          </p>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm">
            Turn this set into a video for Instagram or WhatsApp: you, Chanveer&apos;s
            movement in gold, and your match. No sound. It is made on your phone and goes
            nowhere until you share it.
          </p>
          <Button className="mt-3" onClick={make}>
            Make my video
          </Button>
        </>
      )}
      {err && <p className="mt-2 text-sm font-semibold text-danger">{err}</p>}
    </Card>
  );
}

/* ------------------------------------------------------------------ results */

/** A squat filmed from the front: only the knees, with no score and no match to Chanveer. */
function FrontResult({ front, onAgain }: { front: FrontCheck; onAgain: () => void }) {
  return (
    <Card>
      <Cap>Squat from the front: your knees</Cap>
      <p className="mt-1 text-lg font-bold text-brand">{front.title}</p>
      <p className="mt-1 text-sm">{front.cue}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {front.reps.map((r) => (
          <li
            key={r.n}
            className={`rounded-full px-3 py-1 text-xs font-bold ${levelTone[r.level]}`}
          >
            Rep {r.n}: {levelWord[r.level]}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        We compare how wide your knees are with how wide your feet are at the bottom. From
        the front we cannot check your depth, chest or heels.
      </p>
      <Button className="mt-3" onClick={onAgain}>
        Film it from the side
      </Button>
    </Card>
  );
}

function Results({
  a,
  comparison,
  reference,
  firstName,
  onAgain,
}: {
  a: FormAnalysis;
  comparison: Comparison | null;
  reference: FormReference;
  firstName: string;
  onAgain: () => void;
}) {
  const match: FormMatch | null = comparison?.match ?? null;
  const info = FORM_EXERCISES[a.exercise];
  const [report, setReport] = useState<FormReport | null>(null);
  const [reportErr, setReportErr] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useEffect(() => {
    // Movement progress: kept on this phone only for the prototype.
    const item: HistoryItem = {
      at: new Date().toISOString(),
      exercise: a.exercise,
      score: a.average,
      match: match?.percent ?? null,
      reps: a.reps.length,
    };
    let list: HistoryItem[] = [];
    try {
      list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    } catch {}
    list = [item, ...list].slice(0, 60);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
    } catch {}
    setHistory(list.filter((h) => (h.exercise ?? "squat") === a.exercise));

    fetch("/api/form-check/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        exercise: a.exercise,
        firstName: firstName || undefined,
        side: a.side,
        average: a.average,
        reps: a.reps.map((r) => ({
          n: r.n,
          score: r.score,
          checks: r.checks.map(({ label, level, value, aim }) => ({
            label,
            level,
            value,
            aim,
          })),
        })),
        fatigue: a.fatigue,
        match,
      }),
    })
      .then(async (res) => {
        const j = await res.json();
        if (res.ok) setReport(j.report);
        else setReportErr(j.error || "The written report is not available.");
      })
      .catch(() => setReportErr("The written report is not available right now."));
    // Run once per result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a]);

  const checkRows = a.reps[0]!.checks.map((c, i) => ({
    label: c.label,
    aim: c.aim,
    cells: a.reps.map((r) => r.checks[i]!),
  }));

  return (
    <div className="space-y-4">
      <Card className="bg-brand text-on-brand">
        <Cap>Your {info.short}</Cap>
        <div className="mt-2 flex items-end gap-6">
          <div>
            <p className="text-4xl font-bold">{a.average}</p>
            <p className="text-[11px] opacity-80">form score out of 100</p>
          </div>
          {match && (
            <div>
              <p className="text-4xl font-bold text-[#ffd666]">{match.percent}%</p>
              <p className="text-[11px] opacity-80">like Chanveer</p>
            </div>
          )}
          <div>
            <p className="text-4xl font-bold">{a.reps.length}</p>
            <p className="text-[11px] opacity-80">reps found</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {a.reps.map((r) => (
            <Dial
              key={r.n}
              score={comparison?.perRep[r.n] ?? r.score}
              label={`rep ${r.n}`}
            />
          ))}
        </div>
        <p className="mt-2 text-[11px] opacity-80">
          {match ? "Each circle: how much that rep moved like Chanveer." : ""}
        </p>
      </Card>

      {match && (
        <Card>
          <Cap>Your one thing</Cap>
          <p className="mt-1 text-base font-bold text-brand">{match.focus}</p>
          <div
            className="mt-3 flex gap-0.5"
            role="img"
            aria-label={`Match through the rep: ${info.first} ${avg(match.timeline, 0, 10)}%, ${info.peak} ${avg(match.timeline, 10, 15)}%, ${info.second} ${avg(match.timeline, 15, 25)}%`}
          >
            {match.timeline.map((x, i) => (
              <span
                key={i}
                className="h-4 flex-1 rounded-sm"
                style={{ background: closeColor(x) }}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted">
            <span>
              {info.first} {avg(match.timeline, 0, 10)}%
            </span>
            <span>
              {info.peak} {avg(match.timeline, 10, 15)}%
            </span>
            <span>
              {info.second} {avg(match.timeline, 15, 25)}%
            </span>
          </div>
        </Card>
      )}

      <Card>
        <Cap>Coach&apos;s report</Cap>
        {report ? (
          <div className="mt-2 space-y-3 text-sm">
            <p className="text-base font-bold text-brand">{report.headline}</p>
            <p>{report.verdict}</p>
            {report.wins.length > 0 && (
              <ul className="space-y-1">
                {report.wins.map((w) => (
                  <li key={w} className="flex gap-2">
                    <span className="text-success">✓</span>
                    {w}
                  </li>
                ))}
              </ul>
            )}
            <div>
              <p className="text-xs font-bold uppercase text-muted">Next session</p>
              <ol className="mt-1 space-y-2">
                {report.next_session.slice(0, 3).map((x, i) => (
                  <li key={x.title} className="flex gap-3">
                    <span className="text-lg font-bold text-accent-strong">{i + 1}</span>
                    <span>
                      <b>{x.title}.</b> {x.how}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <p className="font-semibold italic text-brand">“{report.coach_line}”</p>
          </div>
        ) : reportErr ? (
          <p className="mt-2 text-sm text-muted">{reportErr}</p>
        ) : (
          <p className="mt-2 animate-pulse text-sm text-muted">Writing your report…</p>
        )}
      </Card>

      {match && (
        <Card>
          <Cap>You vs Coach Chanveer</Cap>
          <table className="mt-3 w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1">Where you differ most</th>
                <th>You</th>
                <th>Chanveer</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {match.items.map((m) => (
                <tr key={m.label} className="border-t border-line">
                  <td className="py-1.5 font-semibold">{m.label}</td>
                  <td>{m.hers}</td>
                  <td>{m.coach}</td>
                  <td className={m.close ? "text-success" : "text-[#6f5712]"}>
                    {m.diff}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-muted">
            Compared with her own reps: {reference.lessonTitle}. Bodies differ, so a
            different angle is not always a wrong one.
          </p>
        </Card>
      )}

      <Card>
        <Cap>What each rep showed</Cap>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-2">Check</th>
                {a.reps.map((r) => (
                  <th key={r.n} className="px-1">
                    Rep {r.n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {checkRows.map((row) => (
                <tr key={row.label} className="border-t border-line align-top">
                  <td className="py-1.5 pr-2">
                    <b>{row.label}</b>
                    <span className="block text-[10px] text-muted">aim: {row.aim}</span>
                  </td>
                  {row.cells.map((c, i) => (
                    <td key={i} className="px-1 py-1.5">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${levelTone[c.level]}`}
                      >
                        {levelWord[c.level]}
                      </span>
                      <span className="block text-[10px] text-muted">{c.value}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {a.fatigue && (a.fatigue.depthDrop > 8 || a.fatigue.upSlower > 0.4) && (
          <p className="mt-2 text-xs text-muted">
            By the last rep you were {a.fatigue.depthDrop > 8 ? "not going as deep" : ""}
            {a.fatigue.depthDrop > 8 && a.fatigue.upSlower > 0.4 ? " and " : ""}
            {a.fatigue.upSlower > 0.4 ? "coming back more slowly" : ""}: normal tiredness.
          </p>
        )}
        <p className="mt-2 text-xs text-muted">
          <b>Not checked from the side:</b> a rounded back
          {a.exercise === "squat" ? ", knees caving in," : ""} and heels hidden by loose
          trousers. Ask your coach to look at those.
        </p>
        <p className="mt-2 text-[10px] text-muted">
          Both legs measured, {a.framesWithBody} of {a.framesAnalysed} frames. One camera
          gives estimates, not lab numbers. Technique feedback only, not medical advice.
        </p>
      </Card>

      <HowMeasured a={a} />

      {history.length > 1 && (
        <Card>
          <Cap>{info.name} progress (this phone)</Cap>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1">When</th>
                <th>Score</th>
                <th>Like Chanveer</th>
              </tr>
            </thead>
            <tbody>
              {history.slice(0, 8).map((h) => (
                <tr key={h.at} className="border-t border-line">
                  <td className="py-1">
                    {new Date(h.at).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </td>
                  <td>{h.score}</td>
                  <td>{h.match === null ? "-" : `${h.match}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Button onClick={onAgain}>Check another set</Button>
    </div>
  );
}

const avg = (x: number[], from: number, to: number) =>
  Math.round(x.slice(from, to).reduce((s, v) => s + v, 0) / (to - from));

/* The main joint angle over time with each rep marked: shows where the counting may have gone wrong. */
function HowMeasured({ a }: { a: FormAnalysis }) {
  const [open, setOpen] = useState(false);
  const tr = a.trace;
  if (tr.length < 2) return null;
  const W = 320;
  const H = 120;
  const t0 = tr[0]!.t;
  const t1 = tr[tr.length - 1]!.t || 1;
  const X = (t: number) => ((t - t0) / Math.max(0.01, t1 - t0)) * W;
  const Y = (deg: number) => H - (Math.max(40, Math.min(185, deg)) - 40) / (145 / H);
  const line = (k: "main" | "torso") =>
    tr
      .map(
        (p, i) =>
          `${i ? "L" : "M"}${X(p.t).toFixed(1)},${Y(k === "torso" ? p.torso + 90 : p.main).toFixed(1)}`,
      )
      .join(" ");
  return (
    <Card>
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <Cap>How we measured</Cap>
        <span className="text-xs text-muted">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2 text-xs">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full rounded bg-page"
            role="img"
            aria-label={`${a.main} angle over time with each rep marked`}
          >
            {a.reps.map((r) => (
              <g key={r.n}>
                <rect
                  x={X(r.start)}
                  y={0}
                  width={Math.max(1, X(r.end) - X(r.start))}
                  height={H}
                  fill="#d4af37"
                  opacity={0.15}
                />
                <line
                  x1={X(r.bottom)}
                  x2={X(r.bottom)}
                  y1={0}
                  y2={H}
                  stroke="#b8912a"
                  strokeDasharray="3 3"
                />
                <text x={X(r.bottom) + 3} y={11} fontSize={9} fill="#6f5712">
                  rep {r.n}
                </text>
              </g>
            ))}
            <line
              x1={0}
              x2={W}
              y1={Y(90)}
              y2={Y(90)}
              stroke="#94a3b8"
              strokeDasharray="2 4"
            />
            <path d={line("main")} fill="none" stroke="#1b2a4a" strokeWidth={1.5} />
            <path
              d={line("torso")}
              fill="none"
              stroke="#16a34a"
              strokeWidth={1}
              opacity={0.7}
            />
          </svg>
          <p className="text-muted">
            Navy: {a.main} angle. Green: how far your back leans (the dotted line is
            upright). Gold bands: each rep we counted, from when you started to move to
            when you finished.
          </p>
          <ul className="space-y-0.5 text-muted">
            <li>
              Method:{" "}
              {a.measure.mode === "3d"
                ? "3D body points (works even if the phone is not exactly side-on)"
                : "flat picture (best when filmed exactly side-on)"}
            </li>
            <li>Phone tilt corrected: {a.measure.tilt}°</li>
            <li>Body tracker: {poseModel || "-"}</li>
            <li>
              Frames with your body: {a.framesWithBody} of {a.framesAnalysed}
            </li>
          </ul>
          <p className="text-muted">
            If a rep is missing or wrong, tell us the rep number and what you saw.
          </p>
        </div>
      )}
    </Card>
  );
}

function Dial({ score, label }: { score: number; label: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const color = score >= 85 ? "#4ade80" : score >= 70 ? "#d4af37" : "#f87171";
  return (
    <div className="flex flex-col items-center">
      <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,.2)"
          strokeWidth="5"
        />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeDasharray={`${(score / 100) * c} ${c}`}
          transform="rotate(-90 28 28)"
          strokeLinecap="round"
        />
        <text
          x="28"
          y="33"
          textAnchor="middle"
          fontSize="15"
          fontWeight="700"
          fill="white"
        >
          {score}
        </text>
      </svg>
      <span className="text-[10px] opacity-80">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ coach reference */

function ReferenceSetup({
  exercise,
  reference,
  lessons,
}: {
  exercise: FormExercise;
  reference: FormReference;
  lessons: Lesson[];
}) {
  const [lessonId, setLessonId] = useState(reference.lessonId);
  const info = FORM_EXERCISES[exercise];
  const words = info.lesson;
  const mine = lessons.filter((l) =>
    words.some((w) => l.title.toLowerCase().includes(w)),
  );
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [start, setStart] = useState(reference.start);
  const [end, setEnd] = useState(reference.end);
  const [busy, setBusy] = useState<number | null>(null);
  const [found, setFound] = useState<{ a: FormAnalysis; frames: FormFrame[] } | null>(
    null,
  );
  const [saved, setSaved] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  async function open(id: string) {
    setLessonId(id);
    setUrl(null);
    setFound(null);
    setErr("");
    if (!id) return;
    const res = await fetch("/api/video-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lessonId: id }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.src) return setErr(j.error || "Could not load that video.");
    setUrl(j.src);
  }

  async function analyse() {
    const v = videoRef.current;
    if (!v || end - start < 2) return setErr("Mark where her reps start and end first.");
    if (end - start > 40) return setErr("Keep the part under 40 seconds.");
    setErr("");
    setSaved(false);
    setBusy(0);
    try {
      const frames = await trackVideo(v, {
        start,
        end,
        fps: 15,
        onProgress: (s) => setBusy(s),
      });
      const a = analyzeForm(frames, v.videoWidth / v.videoHeight || 16 / 9, exercise);
      if (!a.reps.length)
        setErr(`No full ${info.plural} found in that part. Try a wider part.`);
      setFound({ a, frames });
    } catch (e) {
      console.error(e);
      setErr(
        "Could not read this video here (the video may block reading its frames). Try in Safari on the phone.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!found?.a.reps.length) return;
    const lesson = lessons.find((l) => l.id === lessonId);
    const motion = averageMotion(found.a.motion);
    if (!motion) return setErr("Her movement could not be read. Try another part.");
    const ref: FormReference = {
      exercise,
      lessonId,
      lessonTitle: lesson?.title ?? "Lesson",
      start,
      end,
      savedAt: "",
      reps: found.a.reps.length,
      motions: [motion],
    };
    const r = await saveReferenceAction(JSON.stringify(ref));
    if (r.ok) setSaved(true);
    else setErr("Could not save the reference.");
  }

  const fmt = (t: number) =>
    `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      <Card>
        <Cap>Set Chanveer&apos;s reference</Cap>
        <p className="mt-2 text-sm">
          Chanveer&apos;s {info.short} is already built in, read from her own lesson
          videos. Only change it if you want a different video to be the target: play to
          her reps, mark the start and end, and save.
        </p>
        <p className="mt-2 rounded-card bg-success-soft p-2 text-xs font-semibold text-success">
          In use now: {reference.lessonTitle}
          {reference.lessonId &&
            ` (${fmt(reference.start)}–${fmt(reference.end)}, ${reference.reps} reps)`}
          .
        </p>
        {reference.lessonId && (
          <Button
            variant="ghost"
            className="mt-2"
            onClick={() => resetReferenceAction(exercise)}
          >
            Go back to the built-in one
          </Button>
        )}
        <select
          className="mt-3 w-full rounded-button border border-line bg-surface p-2 text-sm"
          value={lessonId}
          onChange={(e) => open(e.target.value)}
        >
          <option value="">Choose a lesson video…</option>
          {mine.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        {!mine.length && (
          <p className="mt-2 text-xs text-muted">
            No lesson with “{words[0]}” in its title has a video.
          </p>
        )}
      </Card>

      {url && (
        <>
          <SkeletonVideo
            videoRef={videoRef}
            url={url}
            frames={found?.frames ?? null}
            a={found?.a ?? null}
            crossOrigin
            start={start}
          />
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Button
                variant="ghost"
                onClick={() =>
                  setStart(Math.floor((videoRef.current?.currentTime ?? 0) * 10) / 10)
                }
              >
                Reps start here
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  setEnd(Math.ceil((videoRef.current?.currentTime ?? 0) * 10) / 10)
                }
              >
                Reps end here
              </Button>
              <span className="font-semibold">
                {fmt(start)} → {fmt(end)}
              </span>
            </div>
            <Button onClick={analyse} disabled={busy !== null}>
              {busy !== null
                ? `Reading her reps… ${Math.round(busy * 100)}%`
                : "Read her reps"}
            </Button>
          </Card>
        </>
      )}

      {err && <p className="text-sm font-semibold text-danger">{err}</p>}

      {found && found.a.reps.length > 0 && (
        <Card>
          <Cap>Found {found.a.reps.length} reps</Cap>
          <ul className="mt-2 text-sm">
            {found.a.reps[0]!.checks.map((c) => (
              <li key={c.label}>
                {c.label}: {c.value}
              </li>
            ))}
            <li>Form score: {found.a.average}</li>
          </ul>
          <Button className="mt-3" onClick={save} disabled={saved}>
            {saved ? "Saved as the reference ✓" : "Save as Chanveer's reference"}
          </Button>
        </Card>
      )}
    </div>
  );
}
