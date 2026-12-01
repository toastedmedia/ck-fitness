"use client";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { compressPhoto } from "@/lib/image-compress";
import { PENDING_MEAL_PHOTO } from "@/lib/pending-meal-photo";

/**
 * "Log meal": one tap opens the phone's camera. The photo is shrunk, kept in this browser only, and the
 * next screen estimates it. Without AI (or with no scans left) it is a normal link to the Log meal screen.
 */
export function LogMealButton({
  href,
  quick,
  className,
  children,
}: {
  href: string;
  quick: boolean;
  className: string;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!quick)
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );

  async function picked(file: File) {
    setBusy(true);
    try {
      const blob = await compressPhoto(file, 1280, 0.8);
      const data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error("read"));
        r.readAsDataURL(blob);
      });
      sessionStorage.setItem(
        PENDING_MEAL_PHOTO,
        JSON.stringify({ at: Date.now(), data }),
      );
    } catch {
      /* no storage or an unreadable photo: the next screen simply asks for the photo again */
    }
    window.location.assign(href);
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className={className}
      >
        {busy ? "Preparing your photo…" : children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void picked(f);
        }}
      />
    </>
  );
}
