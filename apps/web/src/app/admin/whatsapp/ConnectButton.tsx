"use client";

import { useEffect, useRef, useState } from "react";
import { completeSignup } from "./actions";

type FB = {
  init: (o: object) => void;
  login: (cb: (r: { authResponse?: { code?: string } }) => void, o: object) => void;
};
declare global {
  interface Window {
    FB?: FB;
    fbAsyncInit?: () => void;
  }
}

/**
 * Meta's "Connect WhatsApp" pop-up (Embedded Signup). With "Keep using the WhatsApp Business app"
 * ticked it asks for the number that stays on the phone app (coexistence): Meta shows a QR code to
 * scan from WhatsApp Business -> Settings -> Linked devices / the prompt in the app.
 */
export function ConnectButton({ appId, configId }: { appId: string; configId: string }) {
  const [ready, setReady] = useState(false);
  const [coexist, setCoexist] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = useRef<{ phone_number_id?: string; waba_id?: string }>({});

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!/(^|\.)facebook\.com$/.test(new URL(e.origin).hostname)) return;
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (d?.type === "WA_EMBEDDED_SIGNUP" && d.data)
          ids.current = { ...ids.current, ...d.data };
      } catch {
        /* other messages */
      }
    };
    window.addEventListener("message", onMsg);
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v23.0" });
      setReady(true);
    };
    if (window.FB) window.fbAsyncInit();
    else if (!document.getElementById("fb-sdk")) {
      const s = document.createElement("script");
      s.id = "fb-sdk";
      s.async = true;
      s.crossOrigin = "anonymous";
      s.src = "https://connect.facebook.net/en_US/sdk.js";
      document.body.appendChild(s);
    }
    return () => window.removeEventListener("message", onMsg);
  }, [appId]);

  const connect = () => {
    setMsg(null);
    window.FB?.login(
      (r) => {
        const code = r.authResponse?.code;
        const { phone_number_id, waba_id } = ids.current;
        if (!code || !phone_number_id || !waba_id) {
          setMsg({
            ok: false,
            text: "The Meta window closed before it finished. Try again.",
          });
          return;
        }
        setBusy(true);
        void completeSignup({
          code,
          phoneNumberId: phone_number_id,
          wabaId: waba_id,
          coexistence: coexist,
        })
          .then((res) =>
            setMsg(
              res.ok
                ? { ok: true, text: "Connected. Reload this page." }
                : { ok: false, text: res.error ?? "Did not connect." },
            ),
          )
          .finally(() => setBusy(false));
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          setup: {},
          sessionInfoVersion: "3",
          ...(coexist ? { featureType: "whatsapp_business_app_onboarding" } : {}),
        },
      },
    );
  };

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={coexist}
          onChange={(e) => setCoexist(e.target.checked)}
          className="mt-1"
        />
        <span>
          <b>Keep using the WhatsApp Business app on the phone</b> (same number in both
          places; chats from the phone show here too). Untick only for a number that is
          not on WhatsApp.
        </span>
      </label>
      <button
        type="button"
        onClick={connect}
        disabled={!ready || busy}
        className="inline-flex min-h-11 items-center rounded-xl bg-[#1f9d55] px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
      >
        {busy ? "Connecting…" : ready ? "Connect WhatsApp with Meta" : "Loading Meta…"}
      </button>
      {msg ? (
        <p className={`text-sm font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
