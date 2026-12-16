import { describe, expect, it } from "vitest";
import {
  cleanWaText,
  parseWaWebhook,
  samePhoneDigits,
  validateWaSettings,
  waDisplay,
  waIdOf,
  waStatusRank,
  waWindowLeft,
  waWindowOpen,
} from "./whatsapp";

const wrap = (field: string, value: object) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: "123",
      changes: [{ field, value: { metadata: { phone_number_id: "999001" }, ...value } }],
    },
  ],
});

describe("whatsapp", () => {
  it("turns phone numbers into WhatsApp ids and back", () => {
    expect(waIdOf("(672) 962-2219")).toBe("16729622219");
    expect(waIdOf("+44 7400 123456")).toBe("447400123456");
    expect(waIdOf("12345")).toBeNull();
    expect(waDisplay("16729622219")).toBe("+1 672-962-2219");
    expect(waDisplay("447400123456")).toBe("+447400123456");
    expect(samePhoneDigits("+1 (672) 962-2219", "6729622219")).toBe(true);
    expect(samePhoneDigits("672", "672")).toBe(false);
  });

  it("knows when a free reply is still allowed (24 hours)", () => {
    const now = Date.parse("2026-12-16T12:00:00Z");
    expect(waWindowOpen("2026-12-15T13:00:00Z", now)).toBe(true);
    expect(waWindowOpen("2026-12-15T11:59:00Z", now)).toBe(false);
    expect(waWindowOpen(null, now)).toBe(false);
    expect(waWindowLeft("2026-12-16T10:30:00Z", now)).toBe("22 h 30 min left");
    expect(waWindowLeft("2026-12-15T12:10:00Z", now)).toBe("10 min left");
  });

  it("reads messages, names, photos and delivery updates from Meta", () => {
    const ev = parseWaWebhook(
      wrap("messages", {
        contacts: [{ wa_id: "16045550123", profile: { name: "Priya" } }],
        messages: [
          {
            from: "16045550123",
            id: "wamid.1",
            timestamp: "1797422400",
            type: "text",
            text: { body: "Hi, is there a class Saturday?" },
          },
          {
            from: "16045550123",
            id: "wamid.2",
            timestamp: "1797422460",
            type: "image",
            image: { id: "m1", caption: "my form" },
          },
          {
            from: "16045550123",
            id: "wamid.3",
            timestamp: "1797422470",
            type: "interactive",
            interactive: { list_reply: { title: "Book a call" } },
          },
        ],
        statuses: [
          { id: "wamid.out", status: "read", timestamp: "1797422500" },
          {
            id: "wamid.bad",
            status: "failed",
            timestamp: "1797422500",
            errors: [{ title: "Re-engagement message" }],
          },
          { id: "wamid.odd", status: "weird" },
        ],
      }),
    );
    expect(ev.phoneNumberIds).toEqual(["999001"]);
    expect(ev.inbound).toHaveLength(3);
    expect(ev.inbound[0]).toMatchObject({
      waId: "16045550123",
      name: "Priya",
      kind: "text",
      body: "Hi, is there a class Saturday?",
    });
    expect(ev.inbound[0]!.at).toBe(new Date(1797422400 * 1000).toISOString());
    expect(ev.inbound[1]).toMatchObject({
      kind: "image",
      body: "[Photo] my form",
      mediaId: "m1",
    });
    expect(ev.inbound[2]!.body).toBe("Book a call");
    expect(ev.statuses).toEqual([
      {
        id: "wamid.out",
        status: "read",
        at: new Date(1797422500 * 1000).toISOString(),
        error: null,
      },
      {
        id: "wamid.bad",
        status: "failed",
        at: new Date(1797422500 * 1000).toISOString(),
        error: "Re-engagement message",
      },
    ]);
  });

  it("reads messages the team sent from the phone app, and ignores anything else", () => {
    const ev = parseWaWebhook(
      wrap("smb_message_echoes", {
        message_echoes: [
          {
            from: "16729622219",
            to: "16045550123",
            id: "wamid.e1",
            timestamp: "1797422400",
            type: "text",
            text: { body: "See you at 6!" },
          },
        ],
      }),
    );
    expect(ev.echoes).toEqual([
      {
        to: "16045550123",
        id: "wamid.e1",
        at: new Date(1797422400 * 1000).toISOString(),
        kind: "text",
        body: "See you at 6!",
      },
    ]);
    expect(parseWaWebhook({ object: "page", entry: [] }).inbound).toEqual([]);
    expect(parseWaWebhook(null).inbound).toEqual([]);
  });

  it("never lets a late update undo a read receipt, and cleans replies", () => {
    expect(waStatusRank("read")).toBeGreaterThan(waStatusRank("delivered"));
    expect(waStatusRank("sent")).toBeLessThan(waStatusRank("read"));
    expect(cleanWaText("  hello \r\n there ")).toBe("hello \n there");
    expect(cleanWaText("   ")).toBeNull();
    expect(cleanWaText("x".repeat(5000))).toHaveLength(4096);
  });

  it("checks the connection details typed in Admin", () => {
    const base = {
      phoneNumberId: "",
      wabaId: "",
      displayNumber: "",
      token: "",
      hasSavedToken: false,
      appSecret: "",
      hasSavedSecret: false,
      metaAppId: "",
      configId: "",
      enabled: false,
    };
    expect(validateWaSettings(base).ok).toBe(true);
    expect(validateWaSettings({ ...base, phoneNumberId: "12ab" })).toMatchObject({
      ok: false,
    });
    expect(validateWaSettings({ ...base, displayNumber: "962-2219" })).toMatchObject({
      ok: false,
    });
    expect(validateWaSettings({ ...base, appSecret: "short" })).toMatchObject({
      ok: false,
    });
    expect(
      validateWaSettings({ ...base, enabled: true, phoneNumberId: "1234567" }),
    ).toMatchObject({ ok: false });
    const r = validateWaSettings({
      ...base,
      enabled: true,
      phoneNumberId: " 1234567 ",
      displayNumber: "672 962 2219",
      token: "E".repeat(60),
      appSecret: "a".repeat(32),
    });
    expect(r).toMatchObject({
      ok: true,
      value: { phoneNumberId: "1234567", displayNumber: "+16729622219" },
    });
  });
});
