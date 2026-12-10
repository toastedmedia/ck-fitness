"use client";
import { useEffect, useRef, useState } from "react";
import {
  FORM_EXERCISES,
  analyzeSquat,
  compareToReference,
  type FormFrame,
  type FormMatch,
  type FormReference,
  type SquatAnalysis,
  type StickPose,
} from "@ck/core";
import { Button, Card, Cap } from "@/components/app/ui";
import { BONES, loadPose, poseModel, trackVideo } from "@/lib/pose-runner";
import { saveReferenceAction } from "@/app/(app)/form-check/actions";
import type { FormReport } from "@/app/api/form-check/report/route";

type Lesson = { id: string; title: string };
type Stage =
  | { k: "start" }
  | { k: "camera" }
  | { k: "loaded"; url: string }
  | { k: "working"; url: string; share: number; note: string }
  | { k: "done"; url: string; frames: FormFrame[]; aspect: number; a: SquatAnalysis }
  | { k: "error"; msg: string };

const HISTORY_KEY = "ck-form-history";
type HistoryItem = {
  at: string;
  score: number;
  match: number | null;
  depth: number;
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

export function FormCheck({
  reference,
  lessons,
  firstName,
}: {
  reference: FormReference | null;
  lessons: Lesson[];
  firstName: string;
}) {
  const [tab, setTab] = useState<"check" | "reference">(
    reference ? "check" : "reference",
  );
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(
          [
            ["check", "Check my squat"],
            ["reference", "Chanveer's reference"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === k ? "bg-brand text-on-brand" : "border border-line text-brand"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "check" ? (
        <MemberCheck reference={reference} firstName={firstName} />
      ) : (
        <ReferenceSetup reference={reference} lessons={lessons} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ member flow */

function MemberCheck({
  reference,
  firstName,
}: {
  reference: FormReference | null;
  firstName: string;
}) {
  const [stage, setStage] = useState<Stage>({ k: "start" });
  const videoRef = useRef<HTMLVideoElement>(null);
  const cancel = useRef({ cancelled: false });

  // Start loading the body tracker early, while she sets up the phone.
  useEffect(() => {
    loadPose().catch(() => {});
  }, []);

  const pick = (file: File | Blob) => {
    if (stage.k === "loaded" || stage.k === "done") URL.revokeObjectURL(stage.url);
    setStage({ k: "loaded", url: URL.createObjectURL(file) });
  };

  async function analyse(url: string) {
    const v = videoRef.current;
    if (!v) return;
    cancel.current = { cancelled: false };
    setStage({ k: "working", url, share: 0, note: "Loading the body tracker…" });
    try {
      await ready(v);
      if (v.duration > 45) {
        setStage({
          k: "error",
          msg: "Please use a clip under 45 seconds (3 to 5 squats).",
        });
        return;
      }
      await loadPose();
      const frames = await trackVideo(v, {
        fps: v.duration <= 25 ? 20 : 15,
        signal: cancel.current,
        onProgress: (share) =>
          setStage({
            k: "working",
            url,
            share,
            note: "Finding your body in each frame…",
          }),
      });
      const aspect = v.videoWidth / v.videoHeight || 9 / 16;
      const a = analyzeSquat(frames, aspect);
      if (!a.reps.length) {
        const seen = a.framesAnalysed ? a.framesWithBody / a.framesAnalysed : 0;
        setStage({
          k: "error",
          msg:
            seen < 0.5
              ? "We could not see your whole body in most of the video. Film side-on, 2-3 metres away, head to feet in the frame, in good light."
              : "We saw you, but no full squats. Stand tall between reps and go down at least halfway.",
        });
        return;
      }
      setStage({ k: "done", url, frames, aspect, a });
    } catch (e) {
      console.error(e);
      setStage({
        k: "error",
        msg: "The body tracker could not start on this phone. Please try again, or try in Safari.",
      });
    }
  }

  const url = "url" in stage ? stage.url : null;

  return (
    <div className="space-y-4">
      {stage.k === "start" && (
        <Card>
          <Cap>Step 1 · Film it</Cap>
          <p className="mt-2 text-sm">{FORM_EXERCISES.squat.setup}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => setStage({ k: "camera" })}>Record here</Button>
            <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand">
              Choose a video
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])}
              />
            </label>
          </div>
          <p className="mt-3 text-[11px] text-muted">
            In the iPhone app, use &quot;Record here&quot; or choose a video you filmed
            with the Camera app. Please don&apos;t use &quot;Take Video&quot; in the
            picker in this test version.
          </p>
        </Card>
      )}

      {stage.k === "camera" && (
        <Recorder
          onDone={(blob) => pick(blob)}
          onCancel={() => setStage({ k: "start" })}
        />
      )}

      {stage.k === "error" && (
        <Card>
          <p className="text-sm font-semibold text-danger">{stage.msg}</p>
          <Button className="mt-3" onClick={() => setStage({ k: "start" })}>
            Try again
          </Button>
        </Card>
      )}

      {url && (
        <SkeletonVideo
          videoRef={videoRef}
          url={url}
          frames={stage.k === "done" ? stage.frames : null}
          trace={stage.k === "done" ? stage.a.trace : null}
        />
      )}

      {stage.k === "loaded" && (
        <div className="flex gap-2">
          <Button onClick={() => analyse(stage.url)}>Check my form</Button>
          <Button variant="ghost" onClick={() => setStage({ k: "start" })}>
            Choose another
          </Button>
        </div>
      )}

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
            All on your phone, with the most accurate body tracker. A 15-second clip takes
            about a minute; keep this screen open.
          </p>
        </Card>
      )}

      {stage.k === "done" && (
        <Results
          a={stage.a}
          reference={reference}
          firstName={firstName}
          onAgain={() => setStage({ k: "start" })}
        />
      )}
    </div>
  );
}

function ready(v: HTMLVideoElement): Promise<void> {
  if (v.readyState >= 2 && v.duration) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const ok = () => resolve();
    v.addEventListener("loadeddata", ok, { once: true });
    v.addEventListener("error", () => reject(new Error("video")), { once: true });
    v.load();
  });
}

/* Live camera, video only (no microphone), with a countdown and a 20-second limit. */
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
  const [state, setState] = useState<"starting" | "ready" | "count" | "rec" | "error">(
    "starting",
  );
  const [n, setN] = useState(0);
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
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
        setState("ready");
      } catch {
        setState("error");
      }
    })();
    return () => {
      live = false;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  function begin() {
    setState("count");
    let c = 5;
    setN(c);
    const id = setInterval(() => {
      c -= 1;
      setN(c);
      if (c <= 0) {
        clearInterval(id);
        record();
      }
    }, 1000);
  }

  function record() {
    const s = stream.current;
    if (!s) return;
    const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find(
      (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t),
    );
    const r = new MediaRecorder(s, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = () => {
      s.getTracks().forEach((t) => t.stop());
      onDone(new Blob(parts, { type: r.mimeType || type || "video/mp4" }));
    };
    rec.current = r;
    r.start(250);
    setState("rec");
    let left = 20;
    setN(left);
    const id = setInterval(() => {
      left -= 1;
      setN(left);
      if (left <= 0 || r.state !== "recording") {
        clearInterval(id);
        if (r.state === "recording") r.stop();
      }
    }, 1000);
  }

  if (state === "error")
    return (
      <Card>
        <p className="text-sm font-semibold text-danger">
          The camera did not start. Allow the camera for this app in Settings, or choose a
          video instead.
        </p>
        <Button className="mt-3" onClick={onCancel}>
          Back
        </Button>
      </Card>
    );

  return (
    <Card className="space-y-3">
      <div className="relative overflow-hidden rounded-card bg-black">
        <video
          ref={preview}
          playsInline
          muted
          className="aspect-[9/16] w-full object-cover"
        />
        {(state === "count" || state === "rec") && (
          <div className="absolute inset-x-0 top-3 text-center">
            <span
              className={`rounded-full px-3 py-1 text-sm font-bold text-white ${state === "rec" ? "bg-danger" : "bg-black/60"}`}
            >
              {state === "count" ? `Get in place… ${n}` : `● Recording ${n}s`}
            </span>
          </div>
        )}
      </div>
      <p className="text-xs text-muted">
        Prop the phone up side-on, whole body in the frame. Tap Start, you get 5 seconds
        to get in place, then do 3 to 5 squats.
      </p>
      <div className="flex flex-wrap gap-2">
        {state === "ready" && <Button onClick={begin}>Start</Button>}
        {state === "rec" && <Button onClick={() => rec.current?.stop()}>Stop</Button>}
        {state === "ready" && (
          <Button
            variant="ghost"
            onClick={() =>
              setFacing((f) => (f === "environment" ? "user" : "environment"))
            }
          >
            Flip camera
          </Button>
        )}
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}

/* Video with the tracked skeleton drawn on top while it plays. */
function SkeletonVideo({
  videoRef,
  url,
  frames,
  trace,
  crossOrigin,
  start = 0,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  url: string;
  frames: FormFrame[] | null;
  trace?: SquatAnalysis["trace"] | null;
  crossOrigin?: boolean;
  start?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!frames) return;
    let raf = 0;
    const draw = () => {
      const v = videoRef.current;
      const c = canvas.current;
      if (v && c) {
        const r = v.getBoundingClientRect();
        if (c.width !== Math.round(r.width)) c.width = Math.round(r.width);
        if (c.height !== Math.round(r.height)) c.height = Math.round(r.height);
        const ctx = c.getContext("2d")!;
        ctx.clearRect(0, 0, c.width, c.height);
        const t = v.currentTime - start;
        let f: FormFrame | null = null;
        for (const x of frames) if (!f || Math.abs(x.t - t) < Math.abs(f.t - t)) f = x;
        if (f?.p && Math.abs(f.t - t) < 0.2) {
          // object-contain: where the picture sits inside the element
          const vw = v.videoWidth || 1;
          const vh = v.videoHeight || 1;
          const s = Math.min(c.width / vw, c.height / vh);
          const ox = (c.width - vw * s) / 2;
          const oy = (c.height - vh * s) / 2;
          const P = (i: number) => ({
            x: ox + f!.p![i]!.x * vw * s,
            y: oy + f!.p![i]!.y * vh * s,
          });
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#d4af37";
          for (const [a, b] of BONES) {
            if ((f.p[a]?.v ?? 0) < 0.4 || (f.p[b]?.v ?? 0) < 0.4) continue;
            const A = P(a);
            const B = P(b);
            ctx.beginPath();
            ctx.moveTo(A.x, A.y);
            ctx.lineTo(B.x, B.y);
            ctx.stroke();
          }
          ctx.fillStyle = "#ffffff";
          for (const i of [11, 12, 23, 24, 25, 26, 27, 28]) {
            if ((f.p[i]?.v ?? 0) < 0.4) continue;
            const A = P(i);
            ctx.beginPath();
            ctx.arc(A.x, A.y, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // The measured angles at this moment, so she can check them against the picture.
        if (trace?.length) {
          let m = trace[0]!;
          for (const x of trace) if (Math.abs(x.t - t) < Math.abs(m.t - t)) m = x;
          if (Math.abs(m.t - t) < 0.2) {
            const text = `knee ${m.knee}°  thigh ${m.thigh <= 0 ? "at/below parallel" : m.thigh + "° above"}  torso ${m.torso}°`;
            ctx.font = "600 12px system-ui, sans-serif";
            const w = ctx.measureText(text).width;
            ctx.fillStyle = "rgba(15,23,42,0.75)";
            ctx.fillRect(8, 8, w + 12, 22);
            ctx.fillStyle = "#ffffff";
            ctx.fillText(text, 14, 23);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [frames, trace, videoRef, start]);

  return (
    <div className="relative overflow-hidden rounded-card bg-black">
      <video
        ref={videoRef}
        src={url}
        crossOrigin={crossOrigin ? "anonymous" : undefined}
        playsInline
        muted
        controls={Boolean(frames) || crossOrigin}
        preload="auto"
        className="max-h-[70vh] w-full object-contain"
      />
      {frames && <canvas ref={canvas} className="pointer-events-none absolute inset-0" />}
    </div>
  );
}

/* ------------------------------------------------------------------ results */

function Results({
  a,
  reference,
  firstName,
  onAgain,
}: {
  a: SquatAnalysis;
  reference: FormReference | null;
  firstName: string;
  onAgain: () => void;
}) {
  const match: FormMatch | null = reference
    ? compareToReference(a.reps, reference)
    : null;
  const [report, setReport] = useState<FormReport | null>(null);
  const [reportErr, setReportErr] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useEffect(() => {
    // Movement progress: kept on this phone only for the prototype.
    const item: HistoryItem = {
      at: new Date().toISOString(),
      score: a.average,
      match: match?.percent ?? null,
      depth: a.summary.thighBottom,
      reps: a.reps.length,
    };
    let list: HistoryItem[] = [];
    try {
      list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    } catch {}
    list = [item, ...list].slice(0, 20);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
    setHistory(list);

    fetch("/api/form-check/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        exercise: "squat",
        firstName: firstName || undefined,
        side: a.side,
        average: a.average,
        reps: a.reps.map((r) => ({
          n: r.n,
          score: r.score,
          thighBottom: r.thighBottom,
          torsoBottom: r.torsoBottom,
          shinBottom: r.shinBottom,
          kneeTop: r.kneeTop,
          downSec: r.downSec,
          upSec: r.upSec,
          heelLiftMax: r.heelLiftMax,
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
        <Cap>Your squat</Cap>
        <div className="mt-2 flex items-end gap-6">
          <div>
            <p className="text-4xl font-bold">{a.average}</p>
            <p className="text-[11px] opacity-80">form score out of 100</p>
          </div>
          {match && (
            <div>
              <p className="text-4xl font-bold text-accent">{match.percent}%</p>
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
            <Dial key={r.n} score={r.score} label={`rep ${r.n}`} />
          ))}
        </div>
      </Card>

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

      {match && reference && (
        <Card>
          <Cap>You vs Coach Chanveer</Cap>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Stick pose={a.pose} label="You (deepest rep)" color="#1b2a4a" />
            <Stick pose={reference.pose} label="Chanveer" color="#b8912a" />
          </div>
          <table className="mt-3 w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1">At the bottom</th>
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
            Reference: {reference.lessonTitle}, {reference.reps} reps.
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
            {a.fatigue.upSlower > 0.4 ? "standing up more slowly" : ""}: normal tiredness.
          </p>
        )}
        <p className="mt-2 text-[10px] text-muted">
          Both legs measured, {a.framesWithBody} of {a.framesAnalysed} frames. One camera
          gives estimates, not lab numbers. Technique feedback only, not medical advice.
        </p>
      </Card>

      <HowMeasured a={a} />

      {history.length > 1 && (
        <Card>
          <Cap>Movement progress (this phone)</Cap>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1">When</th>
                <th>Score</th>
                <th>Like Chanveer</th>
                <th>Depth</th>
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
                  <td>{h.depth <= 0 ? "parallel or lower" : `${h.depth}° above`}</td>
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

/* The knee angle over time with each rep marked: shows where the counting may have gone wrong. */
function HowMeasured({ a }: { a: SquatAnalysis }) {
  const [open, setOpen] = useState(false);
  const tr = a.trace;
  if (tr.length < 2) return null;
  const W = 320;
  const H = 120;
  const t0 = tr[0]!.t;
  const t1 = tr[tr.length - 1]!.t || 1;
  const X = (t: number) => ((t - t0) / Math.max(0.01, t1 - t0)) * W;
  const Y = (deg: number) => H - (Math.max(40, Math.min(185, deg)) - 40) / (145 / H);
  const line = (k: "knee" | "thigh") =>
    tr
      .map(
        (p, i) =>
          `${i ? "L" : "M"}${X(p.t).toFixed(1)},${Y(k === "thigh" ? p.thigh + 90 : p.knee).toFixed(1)}`,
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
            aria-label="Knee angle over time with each rep marked"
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
            <path d={line("knee")} fill="none" stroke="#1b2a4a" strokeWidth={1.5} />
            <path
              d={line("thigh")}
              fill="none"
              stroke="#16a34a"
              strokeWidth={1}
              opacity={0.7}
            />
          </svg>
          <p className="text-muted">
            Navy: knee angle (straight leg at the top). Green: thigh (the dotted line is
            parallel to the floor). Gold bands: each rep we counted, from when you started
            to move to when you stood up. The angles also show on your video while it
            plays.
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

function Stick({
  pose,
  label,
  color,
}: {
  pose: StickPose | null;
  label: string;
  color: string;
}) {
  if (!pose)
    return (
      <div className="rounded-card bg-page p-4 text-center text-xs text-muted">
        {label}: no picture
      </div>
    );
  const pts = [pose.toe, pose.ankle, pose.knee, pose.hip, pose.shoulder];
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  return (
    <figure className="rounded-card bg-page p-2">
      <svg
        viewBox="-1.1 -1.9 2.2 2.1"
        className="h-36 w-full"
        role="img"
        aria-label={label}
      >
        <line
          x1="-1.1"
          y1="0.05"
          x2="1.1"
          y2="0.05"
          stroke="#cbd5e1"
          strokeWidth="0.02"
        />
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth="0.07"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="0.05" fill={color} />
        ))}
        <circle cx={pose.shoulder.x} cy={pose.shoulder.y - 0.17} r="0.12" fill={color} />
      </svg>
      <figcaption className="text-center text-[11px] font-semibold">{label}</figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ coach reference */

function ReferenceSetup({
  reference,
  lessons,
}: {
  reference: FormReference | null;
  lessons: Lesson[];
}) {
  const [lessonId, setLessonId] = useState(reference?.lessonId ?? "");
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [start, setStart] = useState(reference?.start ?? 0);
  const [end, setEnd] = useState(reference?.end ?? 0);
  const [busy, setBusy] = useState<number | null>(null);
  const [found, setFound] = useState<{ a: SquatAnalysis; frames: FormFrame[] } | null>(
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
    if (!v || end - start < 2)
      return setErr("Mark where her squats start and end first.");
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
      const a = analyzeSquat(frames, v.videoWidth / v.videoHeight || 16 / 9);
      if (!a.reps.length) setErr("No full squats found in that part. Try a wider part.");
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
    const s = found.a.summary;
    const ref: FormReference = {
      exercise: "squat",
      lessonId,
      lessonTitle: lesson?.title ?? "Lesson",
      start,
      end,
      savedAt: "",
      reps: s.reps,
      thighBottom: s.thighBottom,
      torsoBottom: s.torsoBottom,
      shinBottom: s.shinBottom,
      downSec: s.downSec,
      upSec: s.upSec,
      pose: found.a.pose,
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
          Pick a lesson where Chanveer squats side-on, play to her squats, mark the start
          and end, and save. Her numbers become the target every check is compared with.
        </p>
        {reference && (
          <p className="mt-2 rounded-card bg-success-soft p-2 text-xs font-semibold text-success">
            Saved now: {reference.lessonTitle} ({fmt(reference.start)}–
            {fmt(reference.end)}, {reference.reps} reps, thighs {reference.thighBottom}°
            from parallel).
          </p>
        )}
        <select
          className="mt-3 w-full rounded-button border border-line bg-surface p-2 text-sm"
          value={lessonId}
          onChange={(e) => open(e.target.value)}
        >
          <option value="">Choose a lesson video…</option>
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        {!lessons.length && (
          <p className="mt-2 text-xs text-muted">
            No lesson with “squat” in its title has a video.
          </p>
        )}
      </Card>

      {url && (
        <>
          <SkeletonVideo
            videoRef={videoRef}
            url={url}
            frames={found?.frames ?? null}
            trace={found?.a.trace ?? null}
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
                Squats start here
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  setEnd(Math.ceil((videoRef.current?.currentTime ?? 0) * 10) / 10)
                }
              >
                Squats end here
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
            <li>Depth: thighs {found.a.summary.thighBottom}° from parallel</li>
            <li>Torso lean at the bottom: {found.a.summary.torsoBottom}°</li>
            <li>
              Down {found.a.summary.downSec} s, up {found.a.summary.upSec} s
            </li>
            <li>Form score: {found.a.average}</li>
          </ul>
          <div className="mt-3 w-40">
            <Stick pose={found.a.pose} label="Chanveer" color="#b8912a" />
          </div>
          <Button className="mt-3" onClick={save} disabled={saved}>
            {saved ? "Saved as the reference ✓" : "Save as Chanveer's reference"}
          </Button>
        </Card>
      )}
    </div>
  );
}
