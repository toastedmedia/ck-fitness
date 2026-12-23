import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/events", () => ({ notifyUser: vi.fn() }));
vi.mock("@/lib/assistant/settings", () => ({
  loadAssistantSettings: vi.fn(),
  ownersAndAdmins: vi.fn(),
}));
vi.mock("@/lib/leads", () => ({
  logActivity: vi.fn(),
  readAll: async (
    page: (a: number, b: number) => PromiseLike<{ data: unknown; error?: unknown }>,
  ) => {
    const { data, error } = await page(0, 999);
    return { rows: (data ?? []) as unknown[], error: !!error };
  },
  upsertContact: vi.fn(async () => ({ id: "new-lead", stage: "new" })),
}));
vi.mock("@/lib/secret-box", () => ({
  openSecret: (v: string | null) => v,
  sealSecret: (v: string) => v,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: vi.fn() }));

const {
  WA_NO_CHAT,
  deleteWaChats,
  finishEmbeddedSignup,
  finishWaConnection,
  handleWaWebhook,
  loadWaSync,
  removeOldWaChats,
  waSignatureOk,
} = await import("./whatsapp");
const { notifyUser } = await import("@/lib/events");
const { upsertContact } = await import("@/lib/leads");
const { loadAssistantSettings, ownersAndAdmins } =
  await import("@/lib/assistant/settings");

type Row = Record<string, unknown>;
/** Just enough of the database client for these functions: filters, upsert, update, delete. */
function fakeDb(tables: Record<string, Row[]>) {
  let n = 0;
  const defaults: Record<string, Row> = {
    whatsapp_threads: {
      name: null,
      contact_id: null,
      user_id: null,
      status: "open",
      unread: 0,
      last_inbound_at: null,
      last_preview: "",
    },
  };
  const from = (name: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let op: "select" | "update" | "delete" | "insert" = "select";
    let patch: Row = {};
    const added: Row[] = [];
    const rows = () => (tables[name] ??= []);
    const add = (list: Row[], key?: string, ignore?: boolean) => {
      op = "insert";
      for (const r of list) {
        const old = key ? rows().find((x) => x[key] === r[key]) : undefined;
        if (old) {
          if (!ignore) added.push(Object.assign(old, r));
          continue;
        }
        const row = { id: `${name}-${++n}`, ...defaults[name], ...r };
        rows().push(row);
        added.push(row);
      }
    };
    const run = () => {
      if (op === "insert") return added;
      const hit = rows().filter((r) => tests.every((t) => t(r)));
      if (op === "update") for (const r of hit) Object.assign(r, patch);
      if (op === "delete") tables[name] = rows().filter((r) => !hit.includes(r));
      return hit;
    };
    const q = {
      select: () => q,
      order: () => q,
      range: () => q,
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      lt: (k: string, v: string) => (tests.push((r) => String(r[k]) < v), q),
      like: (k: string, v: string) => (
        tests.push((r) => String(r[k]).startsWith(v.replace(/%$/, ""))),
        q
      ),
      not: (k: string) => (tests.push((r) => r[k] != null), q),
      update: (p: Row) => ((op = "update"), (patch = p), q),
      delete: () => ((op = "delete"), q),
      insert: (r: Row) => (add([r]), q),
      upsert: (r: Row | Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) => (
        add(Array.isArray(r) ? r : [r], o.onConflict, o.ignoreDuplicates),
        q
      ),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: { data: Row[]; error: null }) => unknown) =>
        Promise.resolve({ data: run(), error: null }).then(ok),
    };
    return q;
  };
  return { from } as unknown as Parameters<typeof handleWaWebhook>[0];
}
const hook = (field: string, value: object) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: "1",
      changes: [
        {
          field,
          value: {
            metadata: { phone_number_id: "555555", display_phone_number: "16729622219" },
            ...value,
          },
        },
      ],
    },
  ],
});
const oldMsg = (id: string, from: string, timestamp: string, body: string) => ({
  id,
  from,
  timestamp,
  type: "text",
  text: { body },
  history_context: { status: "read" },
});
const history = hook("history", {
  history: [
    {
      metadata: { progress: 100 },
      threads: [
        {
          id: "16045550123",
          messages: [
            oldMsg("h2", "16729622219", "1790000100", "See you then"),
            oldMsg("h1", "16045550123", "1790000000", "Is Saturday ok?"),
          ],
        },
        {
          id: "16045550777",
          messages: [oldMsg("h3", "16045550777", "1790000000", "Hello")],
        },
      ],
    },
  ],
});
const contacts = hook("smb_app_state_sync", {
  state_sync: [
    {
      type: "contact",
      contact: { full_name: "Priya Gill", phone_number: "16045550123" },
      action: "add",
    },
    {
      type: "contact",
      contact: { full_name: "Never Wrote", phone_number: "16045550999" },
      action: "add",
    },
  ],
});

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

describe("old chats and contacts from the phone", () => {
  let t: Record<string, Row[]>;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadAssistantSettings).mockResolvedValue({
      alerts: "all",
      alert_to: [],
      quiet_start: 0,
      quiet_end: 0,
    } as never);
    vi.mocked(ownersAndAdmins).mockResolvedValue([{ id: "owner" }] as never);
    t = { crm_contacts: [{ id: "lead-1", phone: "(604) 555-0123", user_id: null }] };
  });

  it("saves them as history: no alerts, no unread, no new leads, no reply window", async () => {
    const db = fakeDb(t);
    await handleWaWebhook(db, contacts);
    await handleWaWebhook(db, history);
    await handleWaWebhook(db, history); // Meta can send a part twice.
    expect(t.whatsapp_messages).toHaveLength(3);
    const priya = t.whatsapp_threads!.find((x) => x.wa_id === "16045550123")!;
    expect(priya).toMatchObject({
      name: "Priya Gill",
      contact_id: "lead-1",
      status: "done",
      unread: 0,
      last_inbound_at: null,
      last_preview: "You: See you then",
      last_message_at: new Date(1790000100 * 1000).toISOString(),
    });
    expect(
      t.whatsapp_messages!.filter((m) => m.thread_id === priya.id).map((m) => m.source),
    ).toEqual(["phone", "customer"]);
    expect(
      t.whatsapp_threads!.find((x) => x.wa_id === "16045550999")!.last_message_at,
    ).toBe(WA_NO_CHAT);
    expect(notifyUser).not.toHaveBeenCalled();
    expect(upsertContact).not.toHaveBeenCalled();
    expect((await loadWaSync(db)).progress).toBe(100);
  });

  it("treats the next real message from a saved contact as new", async () => {
    const db = fakeDb(t);
    await handleWaWebhook(db, contacts);
    await handleWaWebhook(
      db,
      hook("messages", {
        messages: [
          {
            from: "16045550999",
            id: "new1",
            timestamp: "1797422400",
            type: "text",
            text: { body: "Hi" },
          },
        ],
      }),
    );
    expect(t.whatsapp_threads!.find((x) => x.wa_id === "16045550999")).toMatchObject({
      name: "Never Wrote",
      status: "open",
      unread: 1,
      contact_id: "new-lead",
    });
    expect(notifyUser).toHaveBeenCalledTimes(1);
  });

  it("deletes one chat with its copies and leaves everything else", async () => {
    const db = fakeDb(t);
    await handleWaWebhook(db, history);
    const id = t.whatsapp_threads!.find((x) => x.wa_id === "16045550123")!.id as string;
    t.whatsapp_messages!.push({ id: "a", thread_id: id, source: "admin", body: "Yes!" });
    t.crm_activities = [
      { contact_id: "lead-1", kind: "whatsapp", body: "WhatsApp from her: Hi" },
      { contact_id: "lead-1", kind: "whatsapp", body: "WhatsApp to her: Yes!" },
      { contact_id: "lead-1", kind: "whatsapp", body: "Staff note typed by hand" },
      { contact_id: "lead-2", kind: "whatsapp", body: "WhatsApp from her: Hi" },
    ];
    t.notifications = [
      { kind: "whatsapp", link: `/admin/whatsapp?t=${id}` },
      { kind: "whatsapp", link: "/admin/whatsapp?t=other" },
    ];
    t.app_settings!.push({
      key: "assistant_style",
      value: [
        { kind: "whatsapp", before: "x", after: "Yes!" },
        { kind: "email", before: "x", after: "Yes!" },
      ],
    });
    expect(await deleteWaChats(db, [id])).toEqual({ ok: true, count: 1 });
    expect(t.whatsapp_threads!.map((x) => x.wa_id)).toEqual(["16045550777"]);
    expect(t.crm_activities!.map((x) => x.body)).toEqual([
      "Staff note typed by hand",
      "WhatsApp from her: Hi",
    ]);
    expect(t.notifications).toHaveLength(1);
    expect(t.app_settings!.find((x) => x.key === "assistant_style")!.value).toHaveLength(
      1,
    );
    expect(t.crm_contacts).toHaveLength(1);
  });
});

describe("letting old chats go", () => {
  const now = Date.parse("2028-01-10T00:00:00Z");
  const last_message_at = "2027-01-01T00:00:00.000Z";
  const thread = (id: string, extra: Row = {}) => ({
    id,
    wa_id: "16045550100",
    contact_id: null,
    user_id: null,
    last_message_at,
    created_at: last_message_at,
    ...extra,
  });
  const member = (user_id: string, status: string) => ({
    user_id,
    status,
    entitlement: "ck_member",
    period_end: null,
    cancel_at_period_end: false,
  });
  const tables = (): Record<string, Row[]> => ({
    whatsapp_threads: [
      thread("stranger"),
      thread("recent", { last_message_at: "2027-12-01T00:00:00.000Z" }),
      thread("client", { contact_id: "c1" }),
      thread("member", { wa_id: "16045550111" }),
      thread("ended", { user_id: "u2" }),
    ],
    crm_contacts: [
      { id: "c1", stage: "client", user_id: null, phone: null },
      { id: "c2", stage: "lost", user_id: null, phone: "6045550100" },
    ],
    memberships: [member("u1", "active"), member("u2", "canceled")],
    profiles: [
      { user_id: "u1", phone: "604-555-0111" },
      { user_id: "u2", phone: "604-555-0122" },
    ],
  });

  it("keeps clients and recent chats, deletes the rest", async () => {
    const t = tables();
    expect(await removeOldWaChats(fakeDb(t), now)).toEqual({ ok: true, count: 2 });
    expect(t.whatsapp_threads!.map((x) => x.id)).toEqual(["recent", "client", "member"]);
  });

  it("deletes nothing when it cannot check who is a client", async () => {
    const t = tables();
    const db = fakeDb(t);
    const broken = {
      from: (name: string) => {
        if (name !== "memberships") return db.from(name as never);
        const q = {
          select: () => q,
          order: () => q,
          range: async () => ({ data: null, error: { message: "down" } }),
        };
        return q;
      },
    } as unknown as typeof db;
    expect((await removeOldWaChats(broken, now)).ok).toBe(false);
    expect(t.whatsapp_threads).toHaveLength(5);
  });
});

describe("connecting a number that stays on the phone app", () => {
  const setup = (display_number: string) => ({
    whatsapp_settings: [
      { id: 1, meta_app_id: "77", app_secret_enc: "s", display_number } as Row,
    ],
  });
  const meta = (fail?: string) => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL | string, init?: RequestInit) => {
        const u = String(url);
        const type = /"sync_type":"(\w+)"/.exec(String(init?.body ?? ""))?.[1];
        calls.push(type ?? new URL(u).pathname.split("/").pop()!);
        if (type && type === fail)
          return Response.json({ error: { message: "Try later" } }, { status: 400 });
        if (u.includes("access_token?")) return Response.json({ access_token: "tok1" });
        if (u.includes("/phone_numbers"))
          return Response.json({
            data: [
              { id: "222222", display_phone_number: "+1 604-555-0000" },
              { id: "111111", display_phone_number: "+1 672-962-2219" },
            ],
          });
        return Response.json({ success: true });
      }),
    );
    return calls;
  };
  const signup = { code: "c", phoneNumberId: null, wabaId: "888888", coexistence: true };

  it("finds the number itself, then asks once for contacts and old chats", async () => {
    const t: Record<string, Row[]> = setup("+1 672-962-2219");
    const db = fakeDb(t);
    const calls = meta();
    expect(await finishEmbeddedSignup(db, signup, "me")).toEqual({ ok: true });
    expect(t.whatsapp_settings![0]).toMatchObject({
      phone_number_id: "111111",
      waba_id: "888888",
    });
    expect(calls).toEqual([
      "access_token",
      "phone_numbers",
      "subscribed_apps",
      "smb_app_state_sync",
      "history",
    ]);
    calls.length = 0;
    await finishWaConnection(db);
    expect(calls).toEqual(["subscribed_apps"]);
  });

  it("never picks another number, and can finish after a problem", async () => {
    const wrong = setup("+1 778-000-0000");
    meta();
    const r = await finishEmbeddedSignup(fakeDb(wrong), signup, "me");
    expect(r.ok).toBe(false);
    expect(wrong.whatsapp_settings[0]!.phone_number_id).toBeNull();

    const db = fakeDb(setup("+1 672-962-2219"));
    meta("history");
    expect((await finishEmbeddedSignup(db, signup, "me")).ok).toBe(false);
    const again = meta();
    expect(await finishWaConnection(db)).toEqual({ ok: true });
    expect(again).toEqual(["subscribed_apps", "history"]);
  });
});
