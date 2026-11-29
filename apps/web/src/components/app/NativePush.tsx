"use client";
import { useEffect } from "react";
import { markPushSettled, setUpNativePush } from "@/lib/native-push";

/**
 * In the iPhone app, once a member is signed in: asks Apple's "Allow notifications?" once, keeps the
 * phone's push token current, and opens the right page when she taps a notification. Does nothing on
 * the website or in the 1.0 app. Other prompts (Apple Health) wait for it via pushSettled().
 */
export function NativePush() {
  useEffect(() => {
    void setUpNativePush(true)
      .catch(() => undefined)
      .finally(markPushSettled);
  }, []);
  return null;
}
