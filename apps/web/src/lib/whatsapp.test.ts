import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/events", () => ({ notifyUser: vi.fn() }));
vi.mock("@/lib/assistant/settings", () => ({
  loadAssistantSettings: vi.fn(),
  ownersAndAdmins: vi.fn(),
}));
vi.mock("@/lib/leads", () => ({
  logActivity: vi.fn(),
  readAll: vi.fn(),
  upsertContact: vi.fn(),
}));
vi.mock("@/lib/secret-box", () => ({ openSecret: vi.fn(), sealSecret: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: vi.fn() }));

const { waSignatureOk } = await import("./whatsapp");

describe("WhatsApp webhook signature", () => {
  const secret = "a".repeat(32);
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
  const sig = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

  it("accepts only deliveries signed with the App secret", () => {
    expect(waSignatureOk(body, sig, secret)).toBe(true);
    expect(waSignatureOk(`${body} `, sig, secret)).toBe(false);
    expect(waSignatureOk(body, sig, "b".repeat(32))).toBe(false);
    expect(waSignatureOk(body, null, secret)).toBe(false);
    expect(waSignatureOk(body, "sha256=abc", secret)).toBe(false);
    expect(waSignatureOk(body, sig, null)).toBe(false);
  });
});
