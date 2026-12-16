/**
 * WhatsApp Business (Meta's WhatsApp Cloud API) inside Admin. Pure rules shared by the app and the
 * tests: reading Meta's webhook payloads, phone numbers as WhatsApp ids, the 24-hour reply window,
 * and checking the connection details typed in Admin.
 */
import { toE164 } from "./sms";

/** Meta: free-form replies are allowed for 24 hours after the person's last message. */
export const WA_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WA_TEXT_MAX = 4096;
export const WA_GRAPH_VERSION = "v23.0";

/** A phone number as WhatsApp's id (digits only, with the country code), or null. */
export function waIdOf(phone: string | null | undefined): string | null {
  const e = toE164(phone);
  return e ? e.slice(1) : null;
}

/** "16729622219" -> "+1 672-962-2219" (other countries: "+44 7400123456"). */
export function waDisplay(waId: string): string {
  const d = waId.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1"))
    return `+1 ${d.slice(1, 4)}-${d.slice(4, 7)}-${d.slice(7)}`;
  return `+${d}`;
}

/** Two phone numbers are the same person when their last 10 digits match (enough for +1 numbers). */
export function samePhoneDigits(
  a: string | null | undefined,
  b: string | null | undefined,
) {
  const x = String(a ?? "").replace(/\D/g, "");
  const y = String(b ?? "").replace(/\D/g, "");
  if (x.length < 7 || y.length < 7) return false;
  return x.slice(-10) === y.slice(-10);
}

/** Is a free-form reply still allowed? (She wrote in the last 24 hours.) */
export function waWindowOpen(lastInboundAt: string | null | undefined, now = Date.now()) {
  if (!lastInboundAt) return false;
  const t = Date.parse(lastInboundAt);
  return Number.isFinite(t) && now - t < WA_WINDOW_MS;
}

/** "5 h 12 min left", or null when the window is closed. */
export function waWindowLeft(lastInboundAt: string | null | undefined, now = Date.now()) {
  if (!waWindowOpen(lastInboundAt, now)) return null;
  const ms = Date.parse(lastInboundAt as string) + WA_WINDOW_MS - now;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h} h ${m} min left` : `${m} min left`;
}

export type WaInbound = {
  waId: string;
  name: string | null;
  id: string;
  at: string;
  kind: string;
  body: string;
  mediaId: string | null;
};
export type WaEcho = { to: string; id: string; at: string; kind: string; body: string };
export type WaStatus = {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  at: string;
  error: string | null;
};
export type WaEvents = {
  phoneNumberIds: string[];
  inbound: WaInbound[];
  echoes: WaEcho[];
  statuses: WaStatus[];
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isoOf = (ts: unknown) => {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0
    ? new Date(n * 1000).toISOString()
    : new Date().toISOString();
};

const MEDIA = ["image", "video", "audio", "document", "sticker"] as const;

/** A message's readable text (captions, buttons, locations...) and media id, whatever its type. */
export function waMessageText(m: Obj): {
  kind: string;
  body: string;
  mediaId: string | null;
} {
  const kind = str(m.type) || "unknown";
  if (kind === "text") return { kind, body: str(obj(m.text).body), mediaId: null };
  if ((MEDIA as readonly string[]).includes(kind)) {
    const media = obj(m[kind]);
    const caption = str(media.caption) || str(media.filename);
    const label = {
      image: "Photo",
      video: "Video",
      audio: "Voice note",
      document: "File",
      sticker: "Sticker",
    }[kind as (typeof MEDIA)[number]];
    return {
      kind,
      body: caption ? `[${label}] ${caption}` : `[${label}]`,
      mediaId: str(media.id) || null,
    };
  }
  if (kind === "button") return { kind, body: str(obj(m.button).text), mediaId: null };
  if (kind === "interactive") {
    const i = obj(m.interactive);
    const pick = obj(i.button_reply).title ?? obj(i.list_reply).title;
    return { kind, body: str(pick) || "[Reply]", mediaId: null };
  }
  if (kind === "reaction")
    return { kind, body: `Reacted ${str(obj(m.reaction).emoji)}`.trim(), mediaId: null };
  if (kind === "location") {
    const l = obj(m.location);
    const where = str(l.name) || str(l.address);
    return { kind, body: `[Location]${where ? ` ${where}` : ""}`, mediaId: null };
  }
  if (kind === "contacts") return { kind, body: "[Contact card]", mediaId: null };
  return {
    kind,
    body: "[A message type the app cannot show yet: open WhatsApp]",
    mediaId: null,
  };
}

const STATUS = new Set(["sent", "delivered", "read", "failed"]);

/**
 * Everything useful in one webhook delivery from Meta: messages people sent us, messages the team
 * sent from the WhatsApp Business app on the phone ("echoes", when the number is shared between the
 * app and the platform), and delivery updates for messages we sent.
 */
export function parseWaWebhook(payload: unknown): WaEvents {
  const out: WaEvents = { phoneNumberIds: [], inbound: [], echoes: [], statuses: [] };
  const p = obj(payload);
  if (p.object !== "whatsapp_business_account") return out;
  for (const entry of arr(p.entry))
    for (const change of arr(obj(entry).changes)) {
      const c = obj(change);
      const v = obj(c.value);
      const pid = str(obj(v.metadata).phone_number_id);
      if (pid && !out.phoneNumberIds.includes(pid)) out.phoneNumberIds.push(pid);
      if (c.field === "messages") {
        const names = new Map<string, string>();
        for (const ct of arr(v.contacts)) {
          const o = obj(ct);
          const n = str(obj(o.profile).name);
          if (str(o.wa_id) && n) names.set(str(o.wa_id), n);
        }
        for (const raw of arr(v.messages)) {
          const m = obj(raw);
          const waId = str(m.from).replace(/\D/g, "");
          if (!waId || !str(m.id)) continue;
          out.inbound.push({
            waId,
            name: names.get(waId) ?? null,
            id: str(m.id),
            at: isoOf(m.timestamp),
            ...waMessageText(m),
          });
        }
        for (const raw of arr(v.statuses)) {
          const s = obj(raw);
          if (!str(s.id) || !STATUS.has(str(s.status))) continue;
          const err = obj(arr(s.errors)[0]);
          out.statuses.push({
            id: str(s.id),
            status: str(s.status) as WaStatus["status"],
            at: isoOf(s.timestamp),
            error:
              str(s.status) === "failed"
                ? (
                    str(obj(err.error_data).details) ||
                    str(err.title) ||
                    str(err.message) ||
                    "Not delivered"
                  ).slice(0, 300)
                : null,
          });
        }
      }
      if (c.field === "smb_message_echoes")
        for (const raw of arr(v.message_echoes)) {
          const m = obj(raw);
          const to = str(m.to).replace(/\D/g, "");
          if (!to || !str(m.id)) continue;
          const t = waMessageText(m);
          out.echoes.push({
            to,
            id: str(m.id),
            at: isoOf(m.timestamp),
            kind: t.kind,
            body: t.body,
          });
        }
    }
  return out;
}

/** Status order: a late "sent" never overwrites "read". */
export function waStatusRank(s: string): number {
  return { sending: 0, sent: 1, delivered: 2, read: 3, failed: 4 }[s] ?? -1;
}

/** A reply as Admin will send it: trimmed, not empty, not longer than WhatsApp allows. */
export function cleanWaText(raw: string): string | null {
  const t = raw.replace(/\r\n/g, "\n").trim();
  return t ? t.slice(0, WA_TEXT_MAX) : null;
}

/** Template names Meta accepts: lowercase letters, numbers and underscores. */
export function isTemplateName(name: string): boolean {
  return /^[a-z0-9_]{1,512}$/.test(name);
}

export type WaSettingsInput = {
  phoneNumberId: string;
  wabaId: string;
  displayNumber: string;
  token: string;
  hasSavedToken: boolean;
  appSecret: string;
  hasSavedSecret: boolean;
  metaAppId: string;
  configId: string;
  enabled: boolean;
};

/** Checks the connection details typed in Admin. Ids are digits; the key and secret are not checked online here. */
export function validateWaSettings(i: WaSettingsInput):
  | {
      ok: true;
      value: {
        phoneNumberId: string | null;
        wabaId: string | null;
        displayNumber: string | null;
        token: string | null;
        appSecret: string | null;
        metaAppId: string | null;
        configId: string | null;
        enabled: boolean;
      };
    }
  | { ok: false; error: string } {
  const id = (v: string) => v.replace(/\s/g, "");
  const ids = {
    phoneNumberId: id(i.phoneNumberId),
    wabaId: id(i.wabaId),
    metaAppId: id(i.metaAppId),
    configId: id(i.configId),
  };
  const names: Record<keyof typeof ids, string> = {
    phoneNumberId: "Phone number ID",
    wabaId: "WhatsApp Business Account ID",
    metaAppId: "Meta app ID",
    configId: "Configuration ID",
  };
  for (const k of Object.keys(ids) as (keyof typeof ids)[])
    if (ids[k] && !/^\d{5,30}$/.test(ids[k]))
      return { ok: false, error: `The ${names[k]} is only numbers (copy it from Meta).` };
  const display = i.displayNumber.trim();
  const e164 = display ? toE164(display) : null;
  if (display && !e164)
    return {
      ok: false,
      error:
        "Write the WhatsApp number with its country code, for example +1 672-962-2219.",
    };
  const token = i.token.trim();
  if (token && (token.length < 40 || /\s/.test(token)))
    return {
      ok: false,
      error: "That does not look like a Meta access key. Copy the whole key again.",
    };
  const secret = i.appSecret.trim();
  if (secret && !/^[0-9a-f]{32}$/i.test(secret))
    return {
      ok: false,
      error: "The App secret is 32 letters and numbers (App settings -> Basic -> Show).",
    };
  if (i.enabled) {
    if (!ids.phoneNumberId)
      return {
        ok: false,
        error: "Add the Phone number ID before switching WhatsApp on.",
      };
    if (!token && !i.hasSavedToken)
      return { ok: false, error: "Add the access key before switching WhatsApp on." };
    if (!secret && !i.hasSavedSecret)
      return { ok: false, error: "Add the App secret before switching WhatsApp on." };
  }
  return {
    ok: true,
    value: {
      phoneNumberId: ids.phoneNumberId || null,
      wabaId: ids.wabaId || null,
      displayNumber: e164,
      token: token || null,
      appSecret: secret || null,
      metaAppId: ids.metaAppId || null,
      configId: ids.configId || null,
      enabled: i.enabled,
    },
  };
}
