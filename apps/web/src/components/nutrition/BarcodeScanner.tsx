"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { normalizeBarcode } from "@ck/core";
import { Button, Card, Cap } from "@/components/app/ui";

/** The browser's own barcode reader (Chrome on Android, some others). Not in TypeScript's DOM types yet. */
interface NativeDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type DetectorClass = {
  new (opts: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

type State = "idle" | "starting" | "scanning" | "error";

function cameraError(e: unknown): string {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera access was not allowed. You can type the barcode below, or allow the camera for this app in your phone's settings.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "We could not find a camera. Type the barcode below instead.";
  return "The camera did not start. Type the barcode below instead.";
}

/**
 * Live barcode scanning with the phone camera (getUserMedia: works in Safari and the iPhone app).
 * Uses the browser's built-in reader when there is one, otherwise the zxing library, loaded only
 * when the camera is opened. Nothing is recorded or uploaded: only the number is used.
 */
export function BarcodeScanner() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const stopZxing = useRef<(() => void) | null>(null);
  const timer = useRef<number | null>(null);
  const done = useRef(false);
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");

  function stop() {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stopZxing.current?.();
    stopZxing.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }

  useEffect(() => stop, []);

  function found(raw: string) {
    const code = normalizeBarcode(raw);
    if (!code || done.current) return;
    done.current = true;
    stop();
    try {
      navigator.vibrate?.(40);
    } catch {
      /* not supported */
    }
    router.push(`/nutrition/scan?code=${code}`);
  }

  async function start() {
    setError("");
    done.current = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("error");
      setError(
        "This browser cannot open the camera here. Type the barcode below instead.",
      );
      return;
    }
    setState("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      stream.current = s;
      const v = video.current!;
      v.srcObject = s;
      await v.play().catch(() => undefined);
      setState("scanning");

      const Detector = (window as unknown as { BarcodeDetector?: DetectorClass })
        .BarcodeDetector;
      const supported = Detector
        ? await Detector.getSupportedFormats?.().catch(() => [] as string[])
        : [];
      if (Detector && supported?.some((f) => FORMATS.includes(f))) {
        const detector = new Detector({
          formats: FORMATS.filter((f) => supported.includes(f)),
        });
        let busy = false;
        timer.current = window.setInterval(async () => {
          if (busy || v.readyState < 2) return;
          busy = true;
          try {
            const codes = await detector.detect(v);
            if (codes[0]?.rawValue) found(codes[0].rawValue);
          } catch {
            /* try the next frame */
          } finally {
            busy = false;
          }
        }, 250);
        return;
      }
      const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
      const { BarcodeFormat, DecodeHintType } = await import("@zxing/library");
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
      ]);
      const reader = new BrowserMultiFormatOneDReader(hints, {
        delayBetweenScanAttempts: 150,
      });
      if (!stream.current) return; // closed while loading
      const controls = await reader.decodeFromStream(s, v, (result) => {
        if (result) found(result.getText());
      });
      stopZxing.current = () => controls.stop();
    } catch (e) {
      stop();
      setState("error");
      setError(cameraError(e));
    }
  }

  const live = state === "starting" || state === "scanning";
  return (
    <Card>
      <Cap>Scan a barcode</Cap>
      <p className="mt-1 text-xs">
        Point your camera at the barcode on a packaged food. Hold it steady, about a hand
        away.
      </p>
      <div
        className={`relative mt-3 overflow-hidden rounded-card bg-brand ${live ? "" : "hidden"}`}
      >
        <video
          ref={video}
          playsInline
          muted
          autoPlay
          aria-label="Camera view for scanning a barcode"
          className="aspect-[4/3] w-full object-cover"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-4 border-accent"
        />
      </div>
      <p role="status" className="mt-2 text-xs font-bold text-brand">
        {state === "starting"
          ? "Opening the camera…"
          : state === "scanning"
            ? "Looking for a barcode…"
            : ""}
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-semibold text-danger">
          {error}
        </p>
      ) : null}
      {live ? (
        <Button
          type="button"
          variant="ghost"
          className="mt-2 w-full"
          onClick={() => {
            stop();
            setState("idle");
          }}
        >
          Stop camera
        </Button>
      ) : (
        <Button type="button" className="mt-2 w-full" onClick={() => void start()}>
          {state === "error" ? "Try the camera again" : "Scan with camera"}
        </Button>
      )}
    </Card>
  );
}
