/* eslint-disable @next/next/no-img-element */
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Plays a lesson video. Nothing loads until she taps Play, so nothing is fetched unless it is
 * watched. A fresh signed link is requested at that moment, and her position is saved as she watches.
 * When the video has streaming versions (HLS), the player picks the quality that suits her
 * connection and switches as it changes, instead of stopping to buffer. iPhone, iPad and Safari
 * play HLS themselves; other browsers use hls.js (loaded only then). If streaming fails, it falls
 * back to the original file from the same position.
 */
export function VideoPlayer({
  lessonId,
  startSeconds,
  hasVideo,
  poster,
  autoStart = false,
  nextHref,
}: {
  lessonId: string;
  startSeconds: number;
  hasVideo: boolean;
  poster?: string | null;
  /** Start playing as soon as the page opens (the program's "auto-play" switches). */
  autoStart?: boolean;
  /** When set, move to this lesson once the video ends (program switch "auto-play next lesson"). */
  nextHref?: string;
}) {
  const router = useRouter();
  const [media, setMedia] = useState<{ src: string; hls?: string }>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  async function play() {
    setLoading(true);
    setError(undefined);
    const res = await fetch("/api/video-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lessonId }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      src?: string;
      hls?: string;
      error?: string;
    };
    setLoading(false);
    if (!res.ok || !body.src)
      return setError(body.error ?? "We could not start the video. Please try again.");
    setMedia({ src: body.src, hls: body.hls });
  }

  // Attach the video: streaming when available, otherwise (or if streaming fails) the original.
  useEffect(() => {
    const el = video.current;
    if (!media || !el) return;
    let stopped = false;
    let detach = () => {};
    const playOriginal = () => {
      if (stopped || el.src === media.src) return;
      const at = el.currentTime;
      detach();
      el.src = media.src;
      el.addEventListener(
        "loadedmetadata",
        () => {
          if (at > 1) el.currentTime = at;
          void el.play().catch(() => undefined);
        },
        { once: true },
      );
    };
    const playNative = () => {
      el.src = media.hls as string;
      el.addEventListener("error", playOriginal, { once: true });
    };
    // Apple's own player (iPhone, iPad, Safari, the iPhone app, AirPlay) only on Apple devices:
    // newer Chrome also says it can play HLS itself, then refuses these streams, so everyone
    // else gets hls.js.
    const native = Boolean(el.canPlayType("application/vnd.apple.mpegurl"));
    const apple = /Apple/.test(navigator.vendor);
    if (!media.hls) el.src = media.src;
    else if (native && apple) playNative();
    else {
      void import("hls.js")
        .then(({ default: Hls }) => {
          if (stopped) return;
          if (!Hls.isSupported()) return native ? playNative() : playOriginal();
          const hls = new Hls({ capLevelToPlayerSize: true });
          hls.on(Hls.Events.ERROR, (_e, d) => {
            if (d.fatal) playOriginal();
          });
          hls.loadSource(media.hls as string);
          hls.attachMedia(el);
          detach = () => hls.destroy();
        })
        .catch(playOriginal);
    }
    return () => {
      stopped = true;
      detach();
    };
  }, [media]);

  useEffect(() => {
    if (autoStart && hasVideo) void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!media || !el) return;
    let lastSent = 0;
    let lastTime = -1;
    let pending = 0; // seconds genuinely watched since the last update
    let firstUpdate = true;
    const send = () => {
      const seconds = Math.floor(el.currentTime);
      if (seconds <= 0 && pending === 0) return;
      const watched = Math.round(pending);
      pending = 0;
      void fetch("/api/lesson-progress", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lessonId, seconds, watched, session: firstUpdate }),
        keepalive: true,
      });
      firstUpdate = false;
    };
    let started = false;
    const onMeta = () => {
      // Only the first load: switching to the original after a streaming error keeps her place.
      if (started) return;
      started = true;
      if (startSeconds > 5 && el.duration > startSeconds + 5)
        el.currentTime = startSeconds;
      void el.play().catch(() => undefined);
    };
    const onTime = () => {
      const t = el.currentTime;
      // Count normal playback only (small forward steps); skipping ahead is not "watching".
      if (lastTime >= 0 && t > lastTime && t - lastTime < 2.5) pending += t - lastTime;
      lastTime = t;
      if (Date.now() - lastSent > 15_000) {
        lastSent = Date.now();
        send();
      }
    };
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("pause", send);
    const onEnded = () => {
      send();
      // The server only completes the lesson when the program has auto-complete switched on.
      void fetch("/api/lesson-complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lessonId }),
        keepalive: true,
      }).finally(() => {
        if (nextHref) router.push(nextHref);
      });
    };
    el.addEventListener("ended", onEnded);
    return () => {
      send();
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("pause", send);
      el.removeEventListener("ended", onEnded);
    };
  }, [media, lessonId, startSeconds, nextHref, router]);

  // No video for this lesson: show just the picture (no text on top), or nothing at all.
  if (!hasVideo) {
    return poster ? (
      <img
        src={poster}
        alt=""
        className="aspect-video w-full rounded-card object-cover"
      />
    ) : null;
  }
  if (media) {
    return (
      <div className="aspect-video overflow-hidden rounded-card bg-brand">
        <video
          ref={video}
          poster={poster ?? undefined}
          controls
          playsInline
          preload="metadata"
          controlsList="nodownload"
          className="size-full"
        >
          Your browser cannot play this video.
        </video>
      </div>
    );
  }
  return (
    <div className="vp-start relative grid aspect-video place-items-center overflow-hidden rounded-card bg-gradient-to-br from-brand-soft to-brand p-4 text-center text-on-brand">
      {poster ? (
        <img src={poster} alt="" className="absolute inset-0 size-full object-cover" />
      ) : null}
      {poster ? (
        <div className="vp-dim absolute inset-0 bg-brand/40" aria-hidden="true" />
      ) : null}
      <div className="relative">
        {hasVideo ? (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={play}
              disabled={loading}
              aria-label="Play video"
              className="grid size-14 place-items-center rounded-full bg-surface text-brand disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
                <path d="M8 5l11 7-11 7z" />
              </svg>
            </button>
            <span className="text-xs">
              {loading
                ? "Getting your video ready..."
                : startSeconds > 5
                  ? "Tap to resume"
                  : "Tap to play"}
            </span>
            {error ? (
              <span role="alert" className="text-xs font-semibold text-accent">
                {error}
              </span>
            ) : null}
          </div>
        ) : (
          <span className="text-xs">Video coming soon. The written steps are below.</span>
        )}
      </div>
    </div>
  );
}
