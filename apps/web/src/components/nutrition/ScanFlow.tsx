"use client";
import { useEffect, useRef, useState } from "react";
import {
  AI_CONSENT_TEXT,
  ESTIMATE_FROM_PHOTO,
  MAX_PHOTO_BYTES,
  photoPath,
} from "@ck/core";
import { Button, Cap, Card, Flash } from "@/components/app/ui";
import {
  MealEditor,
  type EditorInitial,
  type EditorItem,
} from "@/components/nutrition/MealEditor";
import { compressPhoto } from "@/lib/image-compress";
import {
  PENDING_MAX_AGE_MS,
  PENDING_MEAL_PHOTO,
  dataUrlToBlob,
} from "@/lib/pending-meal-photo";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { giveAiConsent, saveMeal, scanMeal } from "@/app/(app)/nutrition/actions";

type Stage = "start" | "working" | "review" | "manual";

const input =
  "mt-1 min-h-11 w-full rounded-2xl border-2 border-line bg-surface px-3 text-sm font-normal";

/**
 * Log a meal: take or choose a photo, describe it, or add it by hand. The AI result is only ever a
 * starting point; nothing is saved until the member confirms.
 */
export function ScanFlow({
  userId,
  base,
  aiAvailable,
  aiConsent,
  scans,
  mode = "meal",
  startManual = false,
}: {
  userId: string;
  base: Omit<EditorInitial, "items">;
  aiAvailable: boolean;
  aiConsent: boolean;
  /** AI scans left today (null = unlimited) and today's limit. */
  scans: { left: number | null; limit: number };
  /** "label": photograph a packaged food's Nutrition Facts table (CK Food Scan, barcode not found). */
  mode?: "meal" | "label";
  startManual?: boolean;
}) {
  const isLabel = mode === "label";
  const [stage, setStage] = useState<Stage>(startManual ? "manual" : "start");
  const [error, setError] = useState("");
  const text = "";
  const [path, setPath] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [initial, setInitial] = useState<EditorInitial | null>(null);
  const [left, setLeft] = useState<number | null>(scans.left);
  const [manualItems, setManualItems] = useState<EditorItem[]>([]);
  const [fix, setFix] = useState("");
  const [version, setVersion] = useState(0);
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);

  async function discardPhoto(p = path) {
    if (!p) return;
    try {
      await createBrowserSupabase().storage.from("meal-photos").remove([p]);
    } catch {
      /* the cleanup job removes strays */
    }
    setPath("");
  }

  async function run(file: File | null, correction = "") {
    setError("");
    setStage("working");
    // A correction re-uses the photo already uploaded; nothing is uploaded twice.
    const reuse = correction ? path : "";
    let uploaded = reuse;
    try {
      if (file) {
        const blob = await compressPhoto(file, 1280, 0.8);
        if (blob.size > MAX_PHOTO_BYTES)
          throw new Error("That photo is too large. Please try another.");
        uploaded = photoPath(userId, crypto.randomUUID());
        const { error: upErr } = await createBrowserSupabase()
          .storage.from("meal-photos")
          .upload(uploaded, blob, { contentType: "image/jpeg", upsert: false });
        if (upErr) throw new Error("We could not upload the photo. Please try again.");
        setPath(uploaded);
        setPreview(URL.createObjectURL(blob));
      }
      const r = await scanMeal({
        photoPath: uploaded || undefined,
        description: correction
          ? `${text} Correction from the member about an earlier estimate: ${correction}`.trim()
          : text,
        mealType: base.mealType,
        kind: isLabel ? "label" : undefined,
      });
      if (!r.ok) {
        if (correction && initial) {
          // Keep what we had; just say why the re-estimate did not work.
          setError(r.error);
          setStage("review");
          return;
        }
        if (uploaded) await discardPhoto(uploaded);
        setPreview(null);
        setError(r.error);
        setStage("start");
        return;
      }
      setFix("");
      setVersion((v) => v + 1);
      setLeft(r.scansLeft);
      const items: EditorItem[] = r.items.map((i) => ({
        name: i.name,
        serving: i.serving,
        grams: i.grams ? String(i.grams) : "",
        calories: String(i.calories),
        protein: String(i.protein),
        carbs: String(i.carbs),
        fat: String(i.fat),
        confidence: i.confidence,
        ai: { calories: i.calories, protein: i.protein, carbs: i.carbs, fat: i.fat },
      }));
      setInitial({
        ...base,
        description: text || base.description,
        items,
        photoPath: uploaded || undefined,
        aiEstimated: true,
        aiModel: r.model,
        aiNotes: r.notes.join(" "),
      });
      setStage("review");
    } catch (e) {
      if (uploaded && !reuse) await discardPhoto(uploaded);
      setError((e as Error).message || "Something went wrong. Please try again.");
      if (correction && initial) {
        setStage("review");
        return;
      }
      setPreview(null);
      setStage("start");
    }
  }

  // "Log meal" already took the photo: estimate it straight away (only once she has agreed to the AI notice).
  useEffect(() => {
    if (isLabel || !aiAvailable || !aiConsent) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(PENDING_MEAL_PHOTO);
      sessionStorage.removeItem(PENDING_MEAL_PHOTO);
    } catch {
      return;
    }
    if (!raw || left === 0) return;
    try {
      const { at, data } = JSON.parse(raw) as { at: number; data: string };
      const blob = Date.now() - at < PENDING_MAX_AGE_MS ? dataUrlToBlob(data) : null;
      if (blob) void run(new File([blob], "meal.jpg", { type: "image/jpeg" }));
    } catch {
      /* an unreadable leftover: she can take the photo again */
    }
    // Runs once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function reset() {
    discardPhoto();
    setPreview(null);
    setInitial(null);
    setStage("start");
  }

  if (stage === "working")
    return (
      <Card className="text-center">
        <p role="status" className="text-sm font-bold text-brand">
          {isLabel ? "Reading the label…" : "Estimating your meal…"}
        </p>
        <p className="mt-1 text-xs text-muted">This can take up to a minute.</p>
      </Card>
    );

  if (stage === "review" && initial)
    return (
      <>
        <p className="text-xs text-muted">
          {isLabel
            ? "Read from your label photo. Check the numbers against the pack before saving."
            : ESTIMATE_FROM_PHOTO}
        </p>
        {error ? <Flash tone="error">{error}</Flash> : null}
        <MealEditor
          key={version}
          action={saveMeal}
          confirmLabel="Confirm meal"
          initial={{ ...initial, photoUrl: preview }}
        />
        <Card>
          <Cap>Something look off?</Cap>
          <label className="mt-1 block text-xs font-bold text-brand">
            Tell the AI what to fix
            <input
              value={fix}
              onChange={(e) => setFix(e.target.value)}
              maxLength={300}
              placeholder="It was 3 rotis, and the dal had no ghee"
              className={input}
            />
          </label>
          <Button
            type="button"
            variant="ghost"
            className="mt-2 w-full"
            onClick={() => {
              if (!fix.trim()) return setError("Type what to fix first.");
              void run(null, fix.trim());
            }}
          >
            Re-estimate (uses 1 AI scan)
          </Button>
        </Card>
        <Button type="button" variant="ghost" onClick={reset}>
          Scan again
        </Button>
        {left !== null ? (
          <p className="text-center text-[11px] text-muted">
            {left} AI scans left today.
          </p>
        ) : null}
      </>
    );

  if (stage === "manual")
    return (
      <>
        <MealEditor
          action={saveMeal}
          confirmLabel="Save meal"
          initial={{ ...base, description: text || base.description, items: manualItems }}
        />
        <Button type="button" variant="ghost" onClick={() => setStage("start")}>
          Back
        </Button>
      </>
    );

  return (
    <>
      {error ? <Flash tone="error">{error}</Flash> : null}
      {aiAvailable && !aiConsent ? (
        <Card>
          <Cap>Before your first scan</Cap>
          <p className="mt-1 text-xs">{AI_CONSENT_TEXT}</p>
          <p className="mt-2 text-[11px] text-muted">
            You can add meals by hand instead. See our Privacy Policy for details.
          </p>
          <form action={giveAiConsent} className="mt-3">
            <Button className="w-full">Continue</Button>
          </form>
        </Card>
      ) : null}
      {aiAvailable && aiConsent && left === 0 ? (
        <Card>
          <Cap>{isLabel ? "Snap the nutrition label" : "AI meal scan"}</Cap>
          <p className="mt-1 text-xs">
            You have used today&apos;s {scans.limit} AI scans. You can still add meals
            manually, and scans reset at midnight.
          </p>
        </Card>
      ) : null}
      {aiAvailable && aiConsent && left !== 0 ? (
        <Card className="text-center">
          <Cap>{isLabel ? "Snap the nutrition label" : "Snap your meal"}</Cap>
          {isLabel ? (
            <p className="mt-1 text-xs">
              Take a clear, close photo of the Nutrition Facts table on the pack. We read
              the numbers for one serving, and you check them before anything is saved.
            </p>
          ) : null}
          <Button
            type="button"
            className="mt-3 w-full"
            onClick={() => cam.current?.click()}
          >
            Take photo
          </Button>
          <button
            type="button"
            onClick={() => pick.current?.click()}
            className="mt-2 min-h-11 text-xs font-bold text-brand underline underline-offset-4"
          >
            Choose from my photos
          </button>
          {left === null ? null : (
            <p className="mt-1 text-[11px] text-muted">
              {left} of {scans.limit} AI scans left today
            </p>
          )}
          <input
            ref={cam}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void run(f);
            }}
          />
          <input
            ref={pick}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void run(f);
            }}
          />
        </Card>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        onClick={() => {
          setManualItems([]);
          setStage("manual");
        }}
      >
        Add manually
      </Button>
    </>
  );
}
