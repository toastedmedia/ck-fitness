import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { A, B, addUser, asUser, freshDb } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await freshDb();
  await addUser(db, A);
  await addUser(db, B);
});

const count = async (table: string) =>
  Number(
    (
      (await db.query(`select count(*)::int as n from public.${table}`)).rows[0] as {
        n: number;
      }
    ).n,
  );

describe("signup trigger", () => {
  it("creates a profile and default notification preferences", async () => {
    expect(await count("profiles")).toBe(2);
    expect(await count("notification_preferences")).toBe(2);
  });
});

describe("members only see their own rows", () => {
  const privateTables: [string, string, unknown[]][] = [
    [
      "weigh_ins",
      "insert into public.weigh_ins (user_id, log_date, weight_kg) values ($1, '2026-10-10', 67.2)",
      [A],
    ],
    [
      "habit_logs",
      "insert into public.habit_logs (user_id, log_date, habit_type, value) values ($1, '2026-10-10', 'water_ml', 250)",
      [A],
    ],
    [
      "body_measurements",
      "insert into public.body_measurements (user_id, log_date, waist_cm) values ($1, '2026-10-10', 74)",
      [A],
    ],
    [
      "weekly_checkins",
      "insert into public.weekly_checkins (user_id, week_start, energy) values ($1, '2026-10-05', 3)",
      [A],
    ],
    [
      "scheduled_actions",
      "insert into public.scheduled_actions (user_id, action_type, scheduled_for) values ($1, 'workout', '2026-10-10')",
      [A],
    ],
  ];

  for (const [table, sql, params] of privateTables) {
    it(`${table}: another member cannot read or write them`, async () => {
      await db.query(sql, params);
      const asB = await asUser(
        db,
        B,
        async () => (await db.query(`select * from public.${table}`)).rows.length,
      );
      expect(asB).toBe(0);
      await expect(
        asUser(db, B, () => db.query(sql, [A])), // B tries to insert a row owned by A
      ).rejects.toThrow();
      const asA = await asUser(
        db,
        A,
        async () => (await db.query(`select * from public.${table}`)).rows.length,
      );
      expect(asA).toBe(1);
    });
  }

  it("profiles and onboarding answers are private", async () => {
    await db.query(
      'insert into public.onboarding_profiles (user_id, height_cm, safety_flags) values ($1, 168, \'{"limitations":"knee"}\')',
      [A],
    );
    const rows = await asUser(
      db,
      B,
      async () =>
        (await db.query("select * from public.onboarding_profiles")).rows.length,
    );
    expect(rows).toBe(0);
    const profiles = await asUser(
      db,
      B,
      async () => (await db.query("select user_id from public.profiles")).rows,
    );
    expect(profiles).toEqual([{ user_id: B }]);
  });

  it("members cannot grant themselves a staff role", async () => {
    await expect(
      asUser(db, A, () =>
        db.query("insert into public.staff_roles (user_id, role) values ($1, 'owner')", [
          A,
        ]),
      ),
    ).rejects.toThrow();
  });

  it("members cannot change their profile email or lift a community ban", async () => {
    for (const set of [
      "email = 'someone.else@example.com'",
      "community_banned = true",
      "community_muted_until = now()",
    ])
      await expect(
        asUser(db, A, () =>
          db.query(`update public.profiles set ${set} where user_id = $1`, [A]),
        ),
      ).rejects.toThrow();
    // Ordinary fields still work.
    await asUser(db, A, () =>
      db.query("update public.profiles set first_name = 'Ann' where user_id = $1", [A]),
    );
    // The server (no signed-in member) may still change them.
    await db.query(
      "update public.profiles set community_banned = true where user_id = $1",
      [A],
    );
    await db.query(
      "update public.profiles set community_banned = false where user_id = $1",
      [A],
    );
  });

  it("refuses an unknown time zone on a profile", async () => {
    await expect(
      db.query("update public.profiles set timezone = 'Not/AZone' where user_id = $1", [
        A,
      ]),
    ).rejects.toThrow();
    await db.query(
      "update public.profiles set timezone = 'America/Toronto' where user_id = $1",
      [A],
    );
    await db.query(
      "update public.profiles set timezone = 'America/Vancouver' where user_id = $1",
      [A],
    );
  });

  it("members cannot write their own risk state", async () => {
    await expect(
      asUser(db, A, () =>
        db.query(
          "insert into public.risk_states (user_id, state) values ($1, 'active')",
          [A],
        ),
      ),
    ).rejects.toThrow();
  });
});

describe("data rules", () => {
  it("allows one steps row per day but many water rows", async () => {
    await db.query(
      "insert into public.habit_logs (user_id, log_date, habit_type, value) values ($1,'2026-10-11','steps',1000)",
      [B],
    );
    await expect(
      db.query(
        "insert into public.habit_logs (user_id, log_date, habit_type, value) values ($1,'2026-10-11','steps',2000)",
        [B],
      ),
    ).rejects.toThrow();
    await db.query(
      "insert into public.habit_logs (user_id, log_date, habit_type, value) values ($1,'2026-10-11','water_ml',250),($1,'2026-10-11','water_ml',500)",
      [B],
    );
  });
  it("blocks two workouts on the same day", async () => {
    await db.query(
      "insert into public.scheduled_actions (user_id, action_type, scheduled_for) values ($1,'workout','2026-10-12')",
      [B],
    );
    await expect(
      db.query(
        "insert into public.scheduled_actions (user_id, action_type, scheduled_for) values ($1,'workout','2026-10-12')",
        [B],
      ),
    ).rejects.toThrow();
  });
  it("rejects impossible weights", async () => {
    await expect(
      db.query(
        "insert into public.weigh_ins (user_id, log_date, weight_kg) values ($1,'2026-10-13',5)",
        [B],
      ),
    ).rejects.toThrow();
  });
});

describe("programs, lessons and access", () => {
  const P_FREE = "10000000-0000-0000-0000-000000000001";
  const P_MEMBER = "10000000-0000-0000-0000-000000000002";
  const P_DRAFT = "10000000-0000-0000-0000-000000000003";
  const P_HIDDEN = "10000000-0000-0000-0000-000000000004";
  const S_FREE = "20000000-0000-0000-0000-000000000001";
  const S_MEMBER = "20000000-0000-0000-0000-000000000002";
  const L_FREE = "30000000-0000-0000-0000-000000000001";
  const L_MEMBER = "30000000-0000-0000-0000-000000000002";
  const L_MIXED = "30000000-0000-0000-0000-000000000003";
  const C = "00000000-0000-0000-0000-00000000000c"; // free member
  const D = "00000000-0000-0000-0000-00000000000d"; // paying member
  const E = "00000000-0000-0000-0000-00000000000e"; // content manager

  beforeAll(async () => {
    for (const u of [C, D, E]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'content_manager')",
      [E],
    );
    await db.query(
      "insert into public.memberships (user_id, status, period_end) values ($1,'active', now() + interval '20 days')",
      [D],
    );
    await db.exec(`
      insert into public.programs (id, slug, title, access_level, published) values
        ('${P_FREE}','free-p','Free program','free',true),
        ('${P_MEMBER}','member-p','Member program','member',true),
        ('${P_DRAFT}','draft-p','Draft program','free',false),
        ('${P_HIDDEN}','hidden-p','Hidden program','hidden',true);
      insert into public.program_sections (id, program_id, title) values
        ('${S_FREE}','${P_FREE}','Week 1'), ('${S_MEMBER}','${P_MEMBER}','Week 1');
      insert into public.lessons (id, section_id, title, instructions, stream_uid, access_override) values
        ('${L_FREE}','${S_FREE}','Free lesson','open text','uid-free',null),
        ('${L_MEMBER}','${S_MEMBER}','Member lesson','paid text','uid-paid',null),
        ('${L_MIXED}','${S_FREE}','Free program, member lesson','paid text','uid-mixed','member');
    `);
  });

  const titles = (rows: unknown[]) =>
    (rows as { title: string }[]).map((r) => r.title).sort();

  it("lists published programs to everyone but hides drafts and hidden ones", async () => {
    const rows = await asUser(
      db,
      C,
      async () => (await db.query("select title from public.programs")).rows,
    );
    expect(titles(rows)).toEqual(["Free program", "Member program"]);
  });

  it("gives free members only free lesson content, never paid text or video IDs", async () => {
    const rows = await asUser(
      db,
      C,
      async () => (await db.query("select title, stream_uid from public.lessons")).rows,
    );
    expect(titles(rows)).toEqual(["Free lesson"]);
  });

  it("lets the outline show locked lessons without their content", async () => {
    const rows = await asUser(
      db,
      C,
      async () => (await db.query("select * from public.lesson_outline")).rows,
    );
    expect(rows).toHaveLength(3);
    expect(Object.keys(rows[0] as object)).not.toContain("stream_uid");
    expect(Object.keys(rows[0] as object)).not.toContain("instructions");
  });

  it("shows meal plans only to members (and staff), never to free accounts", async () => {
    await db.query(
      "insert into public.diet_plans (title, diet, body, starts_on, published) values ('Week plan','vegetarian','- dal', current_date, true)",
    );
    const read = (u: string) =>
      asUser(
        db,
        u,
        async () => (await db.query("select title from public.diet_plans")).rows,
      );
    expect(await read(C)).toHaveLength(0);
    expect(titles(await read(D))).toEqual(["Week plan"]);
    expect(titles(await read(E))).toEqual(["Week plan"]);
  });

  it("unlocks member content for an active membership, including per-lesson overrides", async () => {
    const rows = await asUser(
      db,
      D,
      async () => (await db.query("select title from public.lessons")).rows,
    );
    expect(titles(rows)).toEqual([
      "Free lesson",
      "Free program, member lesson",
      "Member lesson",
    ]);
  });

  it("removes access when the membership expires", async () => {
    await db.query(
      "update public.memberships set period_end = now() - interval '1 day' where user_id = $1",
      [D],
    );
    const rows = await asUser(
      db,
      D,
      async () => (await db.query("select title from public.lessons")).rows,
    );
    expect(titles(rows)).toEqual(["Free lesson"]);
  });

  it("keeps access for a cancelled member until the paid period ends", async () => {
    await db.query(
      "update public.memberships set status='canceled', period_end = now() + interval '5 days' where user_id = $1",
      [D],
    );
    expect(
      await asUser(
        db,
        D,
        async () => (await db.query("select current_entitlement() as e")).rows[0],
      ),
    ).toEqual({ e: "ck_member" });
  });

  it("gives a 3 day grace window for billing problems, then stops", async () => {
    await db.query(
      "update public.memberships set status='past_due', period_end = now() - interval '2 days' where user_id = $1",
      [D],
    );
    expect(
      await asUser(
        db,
        D,
        async () => (await db.query("select current_entitlement() as e")).rows[0],
      ),
    ).toEqual({ e: "ck_member" });
    await db.query(
      "update public.memberships set period_end = now() - interval '10 days' where user_id = $1",
      [D],
    );
    expect(
      await asUser(
        db,
        D,
        async () => (await db.query("select current_entitlement() as e")).rows[0],
      ),
    ).toEqual({ e: "free" });
  });

  it("blocks a free member from recording progress or enrolling in paid content", async () => {
    await expect(
      asUser(db, C, () =>
        db.query(
          "insert into public.lesson_progress (user_id, lesson_id) values ($1,$2)",
          [C, L_MEMBER],
        ),
      ),
    ).rejects.toThrow();
    await expect(
      asUser(db, C, () =>
        db.query(
          "insert into public.program_enrollments (user_id, program_id) values ($1,$2)",
          [C, P_MEMBER],
        ),
      ),
    ).rejects.toThrow();
    await asUser(db, C, () =>
      db.query(
        "insert into public.program_enrollments (user_id, program_id) values ($1,$2)",
        [C, P_FREE],
      ),
    );
  });

  it("stops members editing content or memberships, but lets content managers edit content", async () => {
    await expect(
      asUser(db, C, () => db.query("update public.programs set title = 'hacked'")),
    ).resolves.toBeDefined();
    const still = await db.query(
      "select count(*)::int as n from public.programs where title = 'hacked'",
    );
    expect((still.rows[0] as { n: number }).n).toBe(0); // update matched no rows under RLS
    await expect(
      asUser(db, C, () =>
        db.query("insert into public.memberships (user_id) values ($1)", [A]),
      ),
    ).rejects.toThrow();
    await asUser(db, E, () =>
      db.query("update public.programs set title = 'Free program' where id = $1", [
        P_FREE,
      ]),
    );
    const drafts = await asUser(
      db,
      E,
      async () => (await db.query("select title from public.programs")).rows,
    );
    expect(titles(drafts)).toHaveLength(4);
  });
});

describe("development seed", () => {
  it("loads cleanly on top of the migrations", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const fresh = await freshDb();
    await fresh.exec(readFileSync(join(__dirname, "..", "seed.sql"), "utf8"));
    const n = (await fresh.query("select count(*)::int as n from public.lessons"))
      .rows[0] as { n: number };
    expect(n.n).toBe(5);
    const tags = (
      await fresh.query("select count(*)::int as n from public.program_tag_map")
    ).rows[0] as { n: number };
    expect(tags.n).toBe(11);
  });
});

describe("operations tables", () => {
  const F = "00000000-0000-0000-0000-00000000000f";
  const G = "00000000-0000-0000-0000-000000000010"; // support staff
  beforeAll(async () => {
    await addUser(db, F);
    await addUser(db, G);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'support')",
      [G],
    );
    await db.query(
      "insert into public.notifications (user_id, kind, title) values ($1,'billing','Payment problem')",
      [F],
    );
    await db.query(
      "insert into public.crm_sync_events (user_id, event_type) values ($1,'membership_started')",
      [F],
    );
    await db.query(
      "insert into public.analytics_events (user_id, event_name) values ($1,'signup')",
      [F],
    );
    await db.query(
      "insert into public.weigh_ins (user_id, log_date, weight_kg) values ($1,'2026-10-10',70)",
      [F],
    );
  });

  it("lets a member read and mark her own notifications but not create or read others", async () => {
    expect(
      await asUser(
        db,
        F,
        async () => (await db.query("select * from public.notifications")).rows.length,
      ),
    ).toBe(1);
    expect(
      await asUser(
        db,
        B,
        async () => (await db.query("select * from public.notifications")).rows.length,
      ),
    ).toBe(0);
    await expect(
      asUser(db, F, () =>
        db.query(
          "insert into public.notifications (user_id, kind, title) values ($1,'x','spam')",
          [F],
        ),
      ),
    ).rejects.toThrow();
    await asUser(db, F, () =>
      db.query("update public.notifications set read_at = now()"),
    );
  });

  it("keeps the CRM queue and analytics invisible to members", async () => {
    expect(
      await asUser(
        db,
        F,
        async () => (await db.query("select * from public.crm_sync_events")).rows.length,
      ),
    ).toBe(0);
    expect(
      await asUser(
        db,
        F,
        async () => (await db.query("select * from public.analytics_events")).rows.length,
      ),
    ).toBe(0);
  });

  it("lets members create their own support request only", async () => {
    await asUser(db, F, () =>
      db.query(
        "insert into public.support_requests (user_id, message) values ($1,'Please help')",
        [F],
      ),
    );
    await expect(
      asUser(db, F, () =>
        db.query(
          "insert into public.support_requests (user_id, message) values ($1,'as someone else')",
          [B],
        ),
      ),
    ).rejects.toThrow();
    expect(
      await asUser(
        db,
        B,
        async () => (await db.query("select * from public.support_requests")).rows.length,
      ),
    ).toBe(0);
  });

  it("lets support staff see requests but not body data", async () => {
    expect(
      await asUser(
        db,
        G,
        async () => (await db.query("select * from public.support_requests")).rows.length,
      ),
    ).toBe(1);
    expect(
      await asUser(
        db,
        G,
        async () => (await db.query("select * from public.weigh_ins")).rows.length,
      ),
    ).toBe(0);
    expect(
      await asUser(
        db,
        G,
        async () =>
          (await db.query("select * from public.onboarding_profiles")).rows.length,
      ),
    ).toBe(0);
  });
});

describe("admin support migration", () => {
  it("copies the email onto the profile at signup and when it changes", async () => {
    const H = "00000000-0000-0000-0000-000000000011";
    await addUser(db, H, "hh@example.com");
    expect(
      (
        (await db.query("select email from public.profiles where user_id = $1", [H]))
          .rows[0] as { email: string }
      ).email,
    ).toBe("hh@example.com");
    await db.query("update auth.users set email = 'new@example.com' where id = $1", [H]);
    expect(
      (
        (await db.query("select email from public.profiles where user_id = $1", [H]))
          .rows[0] as { email: string }
      ).email,
    ).toBe("new@example.com");
  });
  it("de-duplicates keyed notifications", async () => {
    await db.query(
      "insert into public.notifications (user_id, kind, title, dedupe_key) values ($1,'workout','Time to train','workout:2026-10-14')",
      [A],
    );
    await expect(
      db.query(
        "insert into public.notifications (user_id, kind, title, dedupe_key) values ($1,'workout','Time to train','workout:2026-10-14')",
        [A],
      ),
    ).rejects.toThrow();
  });
});

describe("daily check-in migration", () => {
  const J = "00000000-0000-0000-0000-000000000012";
  beforeAll(async () => addUser(db, J));
  const row =
    "insert into public.daily_checkins (user_id, check_date, energy, soreness, sleep, mood) values ($1,'2026-10-10','good','mild','fair','okay')";

  it("stores one check-in per member per day, privately", async () => {
    await asUser(db, J, () => db.query(row, [J]));
    await expect(asUser(db, J, () => db.query(row, [J]))).rejects.toThrow(); // second one the same day
    expect(
      await asUser(
        db,
        A,
        async () => (await db.query("select * from public.daily_checkins")).rows.length,
      ),
    ).toBe(0);
    await expect(asUser(db, A, () => db.query(row, [J]))).rejects.toThrow(); // cannot write for someone else
  });
  it("rejects values outside the allowed answers", async () => {
    await expect(
      db.query(
        "insert into public.daily_checkins (user_id, check_date, energy, soreness, sleep, mood) values ($1,'2026-10-11','amazing','mild','fair','okay')",
        [J],
      ),
    ).rejects.toThrow();
  });
  it("saves a barrier reason on a missed workout, and rejects unknown reasons", async () => {
    await db.query(
      "insert into public.scheduled_actions (user_id, action_type, scheduled_for, status, barrier) values ($1,'workout','2026-10-20','skipped','no_time')",
      [J],
    );
    await expect(
      db.query(
        "insert into public.scheduled_actions (user_id, action_type, scheduled_for, barrier) values ($1,'workout','2026-10-21','boredom')",
        [J],
      ),
    ).rejects.toThrow();
  });
});

describe("progress photos", () => {
  const K = "00000000-0000-0000-0000-000000000013";
  const S = "00000000-0000-0000-0000-000000000014"; // staff: owner + support
  beforeAll(async () => {
    await addUser(db, K);
    await addUser(db, S);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'owner'),($1,'support')",
      [S],
    );
  });
  const row =
    "insert into public.progress_photos (user_id, taken_on, week_start, pose, storage_path) values ($1,'2026-10-12','2026-10-12','front', $2)";

  it("lets a member add her own photo record, inside her own folder only", async () => {
    await asUser(db, K, () => db.query(row, [K, `${K}/abc.jpg`]));
    await expect(
      asUser(db, K, () =>
        db.query(row.replace("'front'", "'back'"), [K, `${A}/stolen.jpg`]),
      ),
    ).rejects.toThrow(); // someone else's folder
    await expect(
      asUser(db, K, () => db.query(row, [K, `${K}/dup.jpg`])),
    ).rejects.toThrow(); // one photo per pose per week
  });
  it("hides photos from other members and support staff, but owners can see them", async () => {
    expect(
      await asUser(
        db,
        B,
        async () => (await db.query("select * from public.progress_photos")).rows.length,
      ),
    ).toBe(0);
    // S is an owner (and support): owners read member photos by design.
    expect(
      await asUser(
        db,
        S,
        async () => (await db.query("select * from public.progress_photos")).rows.length,
      ),
    ).toBe(1);
  });
  it("lets her delete her own, but nobody else's", async () => {
    await asUser(db, S, () => db.query("delete from public.progress_photos"));
    expect(
      await asUser(
        db,
        K,
        async () => (await db.query("select * from public.progress_photos")).rows.length,
      ),
    ).toBe(1);
    await asUser(db, K, () => db.query("delete from public.progress_photos"));
    expect(
      await asUser(
        db,
        K,
        async () => (await db.query("select * from public.progress_photos")).rows.length,
      ),
    ).toBe(0);
  });
});

describe("terms acceptance", () => {
  it("copies the acceptance recorded at sign-up onto the profile", async () => {
    const L = "00000000-0000-0000-0000-000000000015";
    await db.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, 'l@example.com', $2)",
      [
        L,
        JSON.stringify({
          terms_accepted_at: "2026-10-12T10:00:00Z",
          terms_version: "2026-10",
        }),
      ],
    );
    const row = (
      await db.query(
        "select terms_accepted_at, terms_version from public.profiles where user_id = $1",
        [L],
      )
    ).rows[0] as { terms_accepted_at: Date; terms_version: string };
    expect(row.terms_version).toBe("2026-10");
    expect(new Date(row.terms_accepted_at).toISOString()).toBe(
      "2026-10-12T10:00:00.000Z",
    );
  });
  it("leaves it empty for accounts created without it", async () => {
    const row = (
      await db.query("select terms_accepted_at from public.profiles where user_id = $1", [
        A,
      ])
    ).rows[0] as { terms_accepted_at: Date | null };
    expect(row.terms_accepted_at).toBeNull();
  });
});

describe("client records for coaching staff", () => {
  const M1 = "00000000-0000-0000-0000-000000000020"; // shared records, not photos
  const M2 = "00000000-0000-0000-0000-000000000021"; // shared nothing
  const M3 = "00000000-0000-0000-0000-000000000022"; // shared records and photos
  const COACH = "00000000-0000-0000-0000-000000000023";
  const SUPPORT = "00000000-0000-0000-0000-000000000024";

  beforeAll(async () => {
    for (const u of [M1, M2, M3, COACH, SUPPORT]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'coach'),($2,'support')",
      [COACH, SUPPORT],
    );
    await db.query(
      "update public.profiles set coach_access_at = now() where user_id in ($1, $2)",
      [M1, M3],
    );
    await db.query(
      "update public.profiles set photo_coach_access_at = now() where user_id = $1",
      [M3],
    );
    for (const u of [M1, M2, M3]) {
      await db.query(
        "insert into public.weigh_ins (user_id, log_date, weight_kg) values ($1,'2026-10-12',70)",
        [u],
      );
      await db.query(
        "insert into public.daily_checkins (user_id, check_date, energy, soreness, sleep, mood) values ($1,'2026-10-12','good','mild','fair','okay')",
        [u],
      );
      await db.query(
        'insert into public.onboarding_profiles (user_id, height_cm, safety_flags) values ($1, 165, \'{"limitations":"knee"}\')',
        [u],
      );
    }
    for (const u of [M1, M3])
      await db.query(
        "insert into public.progress_photos (user_id, taken_on, week_start, pose, storage_path) values ($1,'2026-10-12','2026-10-12','front', $2)",
        [u, `${u}/x.jpg`],
      );
  });

  const rows = (user: string, table: string) =>
    asUser(
      db,
      user,
      async () =>
        (await db.query(`select user_id from public.${table}`)).rows as {
          user_id: string;
        }[],
    );

  it("lets a coach read the records of every member", async () => {
    for (const t of ["weigh_ins", "daily_checkins", "onboarding_profiles"]) {
      expect((await rows(COACH, t)).map((r) => r.user_id)).toEqual(
        expect.arrayContaining([M1, M2, M3]),
      );
    }
  });
  it("lets a coach see every member's photos", async () => {
    expect((await rows(COACH, "progress_photos")).map((r) => r.user_id)).toEqual(
      expect.arrayContaining([M1, M3]),
    );
  });
  it("keeps support staff away from health records entirely", async () => {
    for (const t of [
      "weigh_ins",
      "daily_checkins",
      "onboarding_profiles",
      "progress_photos",
    ])
      expect(await rows(SUPPORT, t)).toHaveLength(0);
  });
  it("does not depend on any old sharing choice", async () => {
    await db.query(
      "update public.profiles set coach_access_at = null where user_id = $1",
      [M1],
    );
    expect((await rows(COACH, "weigh_ins")).map((r) => r.user_id)).toEqual(
      expect.arrayContaining([M1, M2, M3]),
    );
    await db.query(
      "update public.profiles set coach_access_at = now() where user_id = $1",
      [M1],
    );
  });
  it("never lets staff change a member's records", async () => {
    await asUser(db, COACH, () => db.query("update public.weigh_ins set weight_kg = 1"));
    const w = (
      await db.query("select weight_kg from public.weigh_ins where user_id = $1", [M1])
    ).rows[0] as { weight_kg: string };
    expect(Number(w.weight_kg)).toBe(70);
  });
  it("keeps staff notes away from members and lets staff add notes as themselves only", async () => {
    await asUser(db, COACH, () =>
      db.query(
        "insert into public.client_notes (user_id, author_id, body) values ($1,$2,'Prefers morning sessions')",
        [M1, COACH],
      ),
    );
    await expect(
      asUser(db, COACH, () =>
        db.query(
          "insert into public.client_notes (user_id, author_id, body) values ($1,$2,'forged')",
          [M1, SUPPORT],
        ),
      ),
    ).rejects.toThrow();
    expect(await rows(M1, "client_notes")).toHaveLength(0);
    expect(await rows(SUPPORT, "client_notes")).toHaveLength(1);
  });
});

describe("client activity: watch detail and change log", () => {
  const N1 = "00000000-0000-0000-0000-000000000030"; // shares
  const N2 = "00000000-0000-0000-0000-000000000031"; // does not share
  const CO = "00000000-0000-0000-0000-000000000032"; // coach
  beforeAll(async () => {
    for (const u of [N1, N2, CO]) await addUser(db, u);
    await db.query("insert into public.staff_roles (user_id, role) values ($1,'coach')", [
      CO,
    ]);
    await db.query(
      "update public.profiles set coach_access_at = now() where user_id = $1",
      [N1],
    );
  });
  const seen = (user: string, table: string) =>
    asUser(
      db,
      user,
      async () => (await db.query(`select user_id from public.${table}`)).rows.length,
    );

  it("logs what a member changes on her account, ignoring housekeeping updates", async () => {
    await asUser(db, N1, () =>
      db.query(
        "update public.profiles set phone = '+1 604 555 0100', units = 'imperial' where user_id = $1",
        [N1],
      ),
    );
    const count = async () =>
      Number(
        (
          (
            await db.query(
              "select count(*)::int as n from public.client_changes where user_id = $1",
              [N1],
            )
          ).rows[0] as { n: number }
        ).n,
      );
    const before = await count();
    await db.query(
      "update public.profiles set last_active_at = now() where user_id = $1",
      [N1],
    ); // housekeeping only
    expect(await count()).toBe(before);
    const rows = (
      await db.query(
        "select details from public.client_changes where user_id = $1 and details ? 'phone'",
        [N1],
      )
    ).rows as { details: Record<string, { from: unknown; to: unknown }> }[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0].details).sort()).toEqual(["phone", "units"]);
    expect(rows[0].details.units).toEqual({ from: "metric", to: "imperial" });
  });
  it("logs plan and notification changes", async () => {
    await db.query(
      "insert into public.accountability_plans (user_id, weekly_target_workouts) values ($1, 3)",
      [N1],
    );
    await asUser(db, N1, () =>
      db.query(
        "update public.accountability_plans set weekly_target_workouts = 5 where user_id = $1",
        [N1],
      ),
    );
    await asUser(db, N1, () =>
      db.query(
        "update public.notification_preferences set marketing = true where user_id = $1",
        [N1],
      ),
    );
    const sources = (
      (
        await db.query(
          "select distinct source from public.client_changes where user_id = $1",
          [N1],
        )
      ).rows as { source: string }[]
    ).map((r) => r.source);
    expect(sources).toEqual(
      expect.arrayContaining([
        "accountability_plans",
        "notification_preferences",
        "profiles",
      ]),
    );
  });
  it("shows the change log to a coach for every member", async () => {
    await db.query("update public.profiles set phone = '123' where user_id = $1", [N2]);
    const owners = await asUser(
      db,
      CO,
      async () =>
        (await db.query("select distinct user_id from public.client_changes")).rows as {
          user_id: string;
        }[],
    );
    const ids = owners.map((r) => r.user_id);
    expect(ids).toContain(N1);
    expect(ids).toContain(N2);
  });
  it("lets members read nothing from the change log and never write to it", async () => {
    expect(await seen(N1, "client_changes")).toBe(0);
    await expect(
      asUser(db, N1, () =>
        db.query("insert into public.client_changes (user_id, source) values ($1,'x')", [
          N1,
        ]),
      ),
    ).rejects.toThrow();
  });
  it("tracks how much of a video she watched", async () => {
    const lessonProgress = `00000000-0000-0000-0000-0000000000a1`;
    await db.query(
      "insert into public.programs (id, slug, title, access_level, published) values ('90000000-0000-0000-0000-000000000001','p-watch','Watch','free',true)",
    );
    await db.query(
      "insert into public.program_sections (id, program_id, title) values ('91000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','W1')",
    );
    await db.query(
      "insert into public.lessons (id, section_id, title) values ($1,'91000000-0000-0000-0000-000000000001','L')",
      [lessonProgress],
    );
    await asUser(db, N1, () =>
      db.query(
        "insert into public.lesson_progress (user_id, lesson_id, furthest_seconds, watch_seconds, play_count, last_watched_at) values ($1,$2,400,380,2, now())",
        [N1, lessonProgress],
      ),
    );
    const row = await asUser(
      db,
      CO,
      async () =>
        (
          await db.query(
            "select furthest_seconds, watch_seconds, play_count from public.lesson_progress",
          )
        ).rows[0] as {
          furthest_seconds: number;
          watch_seconds: number;
          play_count: number;
        },
    );
    expect(row).toEqual({ furthest_seconds: 400, watch_seconds: 380, play_count: 2 });
  });
  it("turns sharing on for existing pre-launch accounts (the 0013 backfill)", async () => {
    const O = "00000000-0000-0000-0000-000000000033";
    await addUser(db, O);
    await db.query(
      "update public.profiles set onboarding_complete = true where user_id = $1",
      [O],
    );
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const sql = readFileSync(
      join(__dirname, "..", "migrations", "20261020000013_client_activity.sql"),
      "utf8",
    );
    await db.exec(sql.slice(sql.indexOf("update public.profiles")));
    const row = (
      await db.query(
        "select coach_access_at, photo_coach_access_at from public.profiles where user_id = $1",
        [O],
      )
    ).rows[0] as { coach_access_at: Date | null; photo_coach_access_at: Date | null };
    expect(row.coach_access_at).not.toBeNull();
    expect(row.photo_coach_access_at).not.toBeNull();
  });
});

describe("community", () => {
  const P = ["a", "b", "c", "d"].map(
    (c, i) => `00000000-0000-0000-0000-0000000000${(40 + i).toString()}`,
  );
  const [U1, U2, U3, U4] = P;
  const MOD = "00000000-0000-0000-0000-000000000050";
  const NEW = "00000000-0000-0000-0000-000000000051"; // has not accepted the guidelines
  const MUTED = "00000000-0000-0000-0000-000000000052";
  const post = (user: string, body = "Hello community") =>
    asUser(db, user, () =>
      db.query(
        "insert into public.community_posts (user_id, body, category) values ($1,$2,'win') returning id",
        [user, body],
      ),
    );

  beforeAll(async () => {
    for (const u of [...P, MOD, NEW, MUTED]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'support')",
      [MOD],
    );
    await db.query(
      "update public.profiles set onboarding_complete = true, community_accepted_at = now(), first_name = 'Priya', last_name = 'Sharma' where user_id = any($1::uuid[])",
      [[U1, U2, U3, U4]],
    );
    await db.query(
      "update public.profiles set onboarding_complete = true where user_id = any($1::uuid[])",
      [[NEW, MUTED]],
    );
    await db.query(
      "update public.profiles set community_accepted_at = now(), community_muted_until = now() + interval '3 days' where user_id = $1",
      [MUTED],
    );
  });

  it("sets the author name from her profile and ignores any name she tries to send", async () => {
    const r = await asUser(db, U1, () =>
      db.query(
        "insert into public.community_posts (user_id, author_name, body) values ($1,'Someone Else','Hi') returning author_name",
        [U1],
      ),
    );
    expect((r.rows[0] as { author_name: string }).author_name).toBe("Priya S.");
  });
  it("blocks posting until the guidelines are accepted, and while muted", async () => {
    await expect(post(NEW)).rejects.toThrow();
    await expect(post(MUTED)).rejects.toThrow();
  });
  it("blocks posting as someone else", async () => {
    await expect(
      asUser(db, U1, () =>
        db.query(
          "insert into public.community_posts (user_id, body) values ($1,'spoof')",
          [U2],
        ),
      ),
    ).rejects.toThrow();
  });
  it("shows visible posts to members, and a member can still see her own hidden posts", async () => {
    const r = await post(U2, "Visible post");
    const id = (r.rows[0] as { id: string }).id;
    expect(
      (
        await asUser(
          db,
          U3,
          async () =>
            (await db.query("select id from public.community_posts where id = $1", [id]))
              .rows,
        )
      ).length,
    ).toBe(1);
    await db.query("update public.community_posts set status = 'hidden' where id = $1", [
      id,
    ]);
    expect(
      (
        await asUser(
          db,
          U3,
          async () =>
            (await db.query("select id from public.community_posts where id = $1", [id]))
              .rows,
        )
      ).length,
    ).toBe(0);
    expect(
      (
        await asUser(
          db,
          U2,
          async () =>
            (await db.query("select id from public.community_posts where id = $1", [id]))
              .rows,
        )
      ).length,
    ).toBe(1);
    expect(
      (
        await asUser(
          db,
          MOD,
          async () =>
            (await db.query("select id from public.community_posts where id = $1", [id]))
              .rows,
        )
      ).length,
    ).toBe(1);
  });
  it("hides a blocked member's posts in both directions", async () => {
    const id = ((await post(U3, "From U3")).rows[0] as { id: string }).id;
    await asUser(db, U4, () =>
      db.query(
        "insert into public.community_blocks (blocker_id, blocked_id) values ($1,$2)",
        [U4, U3],
      ),
    );
    expect(
      (
        await asUser(
          db,
          U4,
          async () =>
            (await db.query("select id from public.community_posts where id = $1", [id]))
              .rows,
        )
      ).length,
    ).toBe(0);
    const id4 = ((await post(U4, "From U4")).rows[0] as { id: string }).id;
    expect(
      (
        await asUser(
          db,
          U3,
          async () =>
            (await db.query("select id from public.community_posts where id = $1", [id4]))
              .rows,
        )
      ).length,
    ).toBe(0);
  });
  it("hides a post automatically after three different members report it", async () => {
    const id = ((await post(U1, "Questionable post")).rows[0] as { id: string }).id;
    for (const reporter of [U2, U3, U4])
      await asUser(db, reporter, () =>
        db.query(
          "insert into public.community_reports (reporter_id, post_id, reason) values ($1,$2,'spam')",
          [reporter, id],
        ),
      );
    const row = (
      await db.query(
        "select status, report_count from public.community_posts where id = $1",
        [id],
      )
    ).rows[0] as { status: string; report_count: number };
    expect(row).toEqual({ status: "hidden", report_count: 3 });
  });
  it("lets a member report something only once", async () => {
    const id = ((await post(U1, "Another")).rows[0] as { id: string }).id;
    await asUser(db, U2, () =>
      db.query(
        "insert into public.community_reports (reporter_id, post_id, reason) values ($1,$2,'spam')",
        [U2, id],
      ),
    );
    await expect(
      asUser(db, U2, () =>
        db.query(
          "insert into public.community_reports (reporter_id, post_id, reason) values ($1,$2,'other')",
          [U2, id],
        ),
      ),
    ).rejects.toThrow();
  });
  it("counts likes and comments, and keeps reports private to the reporter and staff", async () => {
    const id = ((await post(U1, "Count me")).rows[0] as { id: string }).id;
    await asUser(db, U2, () =>
      db.query("insert into public.community_likes (post_id, user_id) values ($1,$2)", [
        id,
        U2,
      ]),
    );
    await asUser(db, U3, () =>
      db.query("insert into public.community_likes (post_id, user_id) values ($1,$2)", [
        id,
        U3,
      ]),
    );
    await asUser(db, U2, () =>
      db.query(
        "insert into public.community_comments (post_id, user_id, body) values ($1,$2,'Well done')",
        [id, U2],
      ),
    );
    const row = (
      await db.query(
        "select like_count, comment_count from public.community_posts where id = $1",
        [id],
      )
    ).rows[0] as { like_count: number; comment_count: number };
    expect(row).toEqual({ like_count: 2, comment_count: 1 });
    // U1 has reported nothing, so she sees no reports (even about her own posts); staff see them all.
    expect(
      (
        await asUser(
          db,
          U1,
          async () => (await db.query("select * from public.community_reports")).rows,
        )
      ).length,
    ).toBe(0);
    expect(
      (
        await asUser(
          db,
          MOD,
          async () => (await db.query("select * from public.community_reports")).rows,
        )
      ).length,
    ).toBeGreaterThan(0);
  });
  it("stops members editing or hiding other people's posts", async () => {
    const id = ((await post(U1, "Mine")).rows[0] as { id: string }).id;
    await asUser(db, U2, () =>
      db.query("update public.community_posts set status = 'removed' where id = $1", [
        id,
      ]),
    );
    await asUser(db, U2, () =>
      db.query("delete from public.community_posts where id = $1", [id]),
    );
    expect(
      (
        (await db.query("select status from public.community_posts where id = $1", [id]))
          .rows[0] as { status: string }
      ).status,
    ).toBe("visible");
  });
  it("limits a member to ten posts a day", async () => {
    const R = "00000000-0000-0000-0000-000000000053";
    await addUser(db, R);
    await db.query(
      "update public.profiles set onboarding_complete = true, community_accepted_at = now() where user_id = $1",
      [R],
    );
    for (let i = 0; i < 10; i++) await post(R, `post ${i}`);
    await expect(post(R, "one too many")).rejects.toThrow();
  });
  it("lets only staff post announcements, shown as the CK Team", async () => {
    await expect(
      asUser(db, U1, () =>
        db.query(
          "insert into public.community_posts (user_id, body, category) values ($1,'x','announcement')",
          [U1],
        ),
      ),
    ).rejects.toThrow();
    const r = await asUser(db, MOD, () =>
      db.query(
        "insert into public.community_posts (user_id, body, category) values ($1,'Welcome!','announcement') returning author_name",
        [MOD],
      ),
    );
    expect((r.rows[0] as { author_name: string }).author_name).toBe("CK Team");
  });
  it("closes the community to free members when the audience is set to members", async () => {
    await db.query(
      "update public.app_settings set value = '\"members\"' where key = 'community_audience'",
    );
    expect(
      (
        await asUser(
          db,
          U1,
          async () => (await db.query("select id from public.community_posts")).rows,
        )
      ).length,
    ).toBeGreaterThanOrEqual(0);
    const visible = await asUser(
      db,
      U3,
      async () =>
        (
          await db.query(
            "select id from public.community_posts where status = 'visible' and user_id <> $1",
            [U3],
          )
        ).rows,
    );
    expect(visible).toHaveLength(0);
    await db.query(
      "update public.app_settings set value = '\"all\"' where key = 'community_audience'",
    );
  });
});

describe("migrations that are meant to be repeatable", () => {
  it("can be pasted and run a second time without errors (0012 to 0015)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const fresh = await freshDb();
    for (const f of [
      "20261019000012_sharing_decision.sql",
      "20261020000013_client_activity.sql",
      "20261021000014_community.sql",
    ]) {
      await fresh.exec(readFileSync(join(__dirname, "..", "migrations", f), "utf8")); // second run
    }
    const n = (await fresh.query("select count(*)::int as n from public.community_posts"))
      .rows[0] as { n: number };
    expect(n.n).toBe(0);
  });
});

describe("community feed: reactions, photos with approval, edits, replies, directory", () => {
  const [A1, A2, A3] = ["60", "61", "62"].map(
    (n) => `00000000-0000-0000-0000-0000000000${n}`,
  );
  const STAFF = "00000000-0000-0000-0000-000000000063";
  beforeAll(async () => {
    for (const u of [A1, A2, A3, STAFF]) await addUser(db, u);
    await db.query("insert into public.staff_roles (user_id, role) values ($1,'owner')", [
      STAFF,
    ]);
    await db.query(
      "update public.profiles set onboarding_complete = true, community_accepted_at = now(), first_name = 'Mia', last_name = 'Singh' where user_id = any($1::uuid[])",
      [[A1, A2, A3, STAFF]],
    );
  });
  const mkPost = async (u: string, extra = "") =>
    (
      (
        await asUser(db, u, () =>
          db.query(
            `insert into public.community_posts (user_id, body, category${extra ? ", has_images" : ""}) values ($1,'Hello there','win'${extra ? ", true" : ""}) returning id`,
            [u],
          ),
        )
      ).rows[0] as { id: string }
    ).id;
  const canSee = async (u: string, id: string) =>
    (
      await asUser(
        db,
        u,
        async () =>
          (await db.query("select id from public.community_posts where id = $1", [id]))
            .rows,
      )
    ).length === 1;

  it("keeps one reaction per member and counts each type", async () => {
    const id = await mkPost(A1);
    await asUser(db, A2, () =>
      db.query(
        "insert into public.community_likes (post_id, user_id, reaction) values ($1,$2,'love')",
        [id, A2],
      ),
    );
    await asUser(db, A3, () =>
      db.query(
        "insert into public.community_likes (post_id, user_id, reaction) values ($1,$2,'strong')",
        [id, A3],
      ),
    );
    await asUser(db, A3, () =>
      db.query(
        "update public.community_likes set reaction = 'love' where post_id = $1 and user_id = $2",
        [id, A3],
      ),
    );
    const row = (
      await db.query(
        "select like_count, reaction_counts from public.community_posts where id = $1",
        [id],
      )
    ).rows[0] as { like_count: number; reaction_counts: Record<string, number> };
    expect(row.like_count).toBe(2);
    expect(row.reaction_counts).toEqual({ love: 2 });
    await expect(
      asUser(db, A2, () =>
        db.query(
          "insert into public.community_likes (post_id, user_id, reaction) values ($1,$2,'like')",
          [id, A2],
        ),
      ),
    ).rejects.toThrow();
  });
  it("holds a photo post for approval until staff approve it, then shows it", async () => {
    const id = await mkPost(A1, "img");
    expect(
      (
        (
          await db.query(
            "select approval_status from public.community_posts where id = $1",
            [id],
          )
        ).rows[0] as { approval_status: string }
      ).approval_status,
    ).toBe("pending");
    await asUser(db, A1, () =>
      db.query(
        "insert into public.community_post_images (post_id, user_id, storage_path, position) values ($1,$2,$3,0)",
        [id, A1, `${A1}/p1.jpg`],
      ),
    );
    expect(await canSee(A2, id)).toBe(false);
    expect(await canSee(A1, id)).toBe(true);
    await asUser(db, STAFF, () =>
      db.query(
        "update public.community_posts set approval_status = 'approved' where id = $1",
        [id],
      ),
    );
    expect(await canSee(A2, id)).toBe(true);
    expect(
      (
        await asUser(
          db,
          A2,
          async () =>
            (
              await db.query(
                "select id from public.community_post_images where post_id = $1",
                [id],
              )
            ).rows,
        )
      ).length,
    ).toBe(1);
  });
  it("cannot sneak photos past approval by adding them after posting", async () => {
    const id = await mkPost(A2); // posted as text, approved
    expect(await canSee(A3, id)).toBe(true);
    await asUser(db, A2, () =>
      db.query(
        "insert into public.community_post_images (post_id, user_id, storage_path) values ($1,$2,$3)",
        [id, A2, `${A2}/late.jpg`],
      ),
    );
    expect(await canSee(A3, id)).toBe(false); // back to pending
  });
  it("limits a post to four photos and own-folder paths", async () => {
    const id = await mkPost(A3);
    for (let i = 0; i < 4; i++)
      await asUser(db, A3, () =>
        db.query(
          "insert into public.community_post_images (post_id, user_id, storage_path, position) values ($1,$2,$3,$4)",
          [id, A3, `${A3}/i${i}.jpg`, i],
        ),
      );
    await expect(
      asUser(db, A3, () =>
        db.query(
          "insert into public.community_post_images (post_id, user_id, storage_path) values ($1,$2,$3)",
          [id, A3, `${A3}/i5.jpg`],
        ),
      ),
    ).rejects.toThrow();
    const id2 = await mkPost(A3);
    await expect(
      asUser(db, A3, () =>
        db.query(
          "insert into public.community_post_images (post_id, user_id, storage_path) values ($1,$2,$3)",
          [id2, A3, `${A1}/x.jpg`],
        ),
      ),
    ).rejects.toThrow();
  });
  it("shows staff posts without approval and marks them as staff", async () => {
    const r = await asUser(db, STAFF, () =>
      db.query(
        "insert into public.community_posts (user_id, body, has_images) values ($1,'From the team', true) returning id, is_staff, approval_status",
        [STAFF],
      ),
    );
    expect(r.rows[0]).toMatchObject({ is_staff: true, approval_status: "approved" });
  });
  it("lets authors fix typos but never change status, approval, counts or pinning", async () => {
    const id = await mkPost(A1);
    await asUser(db, A1, () =>
      db.query(
        "update public.community_posts set body = 'Fixed typo', status = 'removed', pinned = true, approval_status = 'pending', like_count = 99 where id = $1",
        [id],
      ),
    );
    const row = (
      await db.query(
        "select body, status, pinned, approval_status, like_count, edited_at from public.community_posts where id = $1",
        [id],
      )
    ).rows[0] as Record<string, unknown>;
    expect(row).toMatchObject({
      body: "Fixed typo",
      status: "visible",
      pinned: false,
      approval_status: "approved",
      like_count: 0,
    });
    expect(row.edited_at).not.toBeNull();
  });
  it("stops edits after fifteen minutes", async () => {
    const id = await mkPost(A1);
    await db.query(
      "update public.community_posts set created_at = now() - interval '20 minutes' where id = $1",
      [id],
    );
    await asUser(db, A1, () =>
      db.query("update public.community_posts set body = 'too late' where id = $1", [id]),
    );
    expect(
      (
        (await db.query("select body from public.community_posts where id = $1", [id]))
          .rows[0] as { body: string }
      ).body,
    ).toBe("Hello there");
  });
  it("supports one level of replies only", async () => {
    const id = await mkPost(A1);
    const c1 = (
      (
        await asUser(db, A2, () =>
          db.query(
            "insert into public.community_comments (post_id, user_id, body) values ($1,$2,'Top') returning id",
            [id, A2],
          ),
        )
      ).rows[0] as { id: string }
    ).id;
    const c2 = (
      (
        await asUser(db, A3, () =>
          db.query(
            "insert into public.community_comments (post_id, user_id, body, parent_id) values ($1,$2,'Reply',$3) returning id",
            [id, A3, c1],
          ),
        )
      ).rows[0] as { id: string }
    ).id;
    await expect(
      asUser(db, A1, () =>
        db.query(
          "insert into public.community_comments (post_id, user_id, body, parent_id) values ($1,$2,'Too deep',$3)",
          [id, A1, c2],
        ),
      ),
    ).rejects.toThrow();
  });
  it("lists members in the directory unless they opt out, with names from their profile", async () => {
    await asUser(db, A1, () =>
      db.query(
        "insert into public.community_profiles (user_id, bio) values ($1,'Love morning walks')",
        [A1],
      ),
    );
    await asUser(db, A2, () =>
      db.query(
        "insert into public.community_profiles (user_id, show_in_directory) values ($1,false)",
        [A2],
      ),
    );
    const seen = await asUser(
      db,
      A3,
      async () =>
        (await db.query("select user_id, display_name from public.community_profiles"))
          .rows as { user_id: string; display_name: string }[],
    );
    expect(seen).toEqual([{ user_id: A1, display_name: "Mia S." }]);
    await db.query("update public.profiles set last_name = 'Brown' where user_id = $1", [
      A1,
    ]);
    expect(
      (
        (
          await db.query(
            "select display_name from public.community_profiles where user_id = $1",
            [A1],
          )
        ).rows[0] as { display_name: string }
      ).display_name,
    ).toBe("Mia B.");
  });
  it("keeps push devices private to their owner and removes them with the account", async () => {
    await asUser(db, A1, () =>
      db.query(
        "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,'https://push.example/a','k','a')",
        [A1],
      ),
    );
    const other = await asUser(
      db,
      A2,
      async () =>
        (await db.query("select id from public.push_subscriptions")).rows.length,
    );
    expect(other).toBe(0);
    await expect(
      asUser(db, A2, () =>
        db.query(
          "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,'https://push.example/b','k','a')",
          [A1],
        ),
      ),
    ).rejects.toThrow();
    await asUser(db, A2, () =>
      db.query("delete from public.push_subscriptions where user_id = $1", [A1]),
    );
    const mine = await asUser(
      db,
      A1,
      async () =>
        (await db.query("select id from public.push_subscriptions")).rows.length,
    );
    expect(mine).toBe(1);
  });
  it("copies the name and phone given at sign-up onto the new profile", async () => {
    const id = "00000000-0000-0000-0000-0000000000f9";
    await db.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1,'new@example.com',$2)",
      [
        id,
        JSON.stringify({ first_name: "Asha", last_name: "Brar", phone: "+16045550100" }),
      ],
    );
    const row = (
      await db.query(
        "select first_name, last_name, phone from public.profiles where user_id = $1",
        [id],
      )
    ).rows[0] as { first_name: string; last_name: string; phone: string };
    expect(row).toEqual({ first_name: "Asha", last_name: "Brar", phone: "+16045550100" });
  });
  it("links a friend to the member whose referral code they signed up with, and keeps codes private to the server", async () => {
    const inviter = "00000000-0000-0000-0000-0000000000e1";
    const friend = "00000000-0000-0000-0000-0000000000e2";
    await db.query(
      "insert into auth.users (id, email) values ($1,'inviter@example.com')",
      [inviter],
    );
    const code = (
      (
        await db.query("select referral_code from public.profiles where user_id = $1", [
          inviter,
        ])
      ).rows[0] as { referral_code: string }
    ).referral_code;
    expect(code).toHaveLength(10);
    await db.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1,'friend@example.com',$2)",
      [friend, JSON.stringify({ referral_code: code.toUpperCase() })],
    );
    const link = (
      await db.query("select referred_by from public.profiles where user_id = $1", [
        friend,
      ])
    ).rows[0] as { referred_by: string };
    expect(link.referred_by).toBe(inviter);
    await expect(
      asUser(db, friend, () =>
        db.query("update public.profiles set referred_by = $1 where user_id = $2", [
          friend,
          friend,
        ]),
      ),
    ).rejects.toThrow();
  });
  it("keeps member tags visible to staff only", async () => {
    const tag = (
      await db.query("insert into public.member_tags (name) values ('VIP') returning id")
    ).rows[0] as { id: string };
    await db.query("insert into public.member_tag_map (user_id, tag_id) values ($1,$2)", [
      A1,
      tag.id,
    ]);
    const asMember = await asUser(
      db,
      A1,
      async () => (await db.query("select 1 from public.member_tag_map")).rows.length,
    );
    expect(asMember).toBe(0);
    await expect(
      asUser(db, A1, () =>
        db.query("insert into public.member_tags (name) values ('x')"),
      ),
    ).rejects.toThrow();
    await expect(
      db.query("insert into public.member_tags (name) values ('vip')"),
    ).rejects.toThrow();
  });
});

describe("nutrition records", () => {
  const N1 = "00000000-0000-0000-0000-000000000a01"; // shares records and nutrition
  const N2 = "00000000-0000-0000-0000-000000000a02"; // shares records, nutrition sharing OFF
  const N3 = "00000000-0000-0000-0000-000000000a03"; // shares nothing
  const NCOACH = "00000000-0000-0000-0000-000000000a04";
  const NSUPPORT = "00000000-0000-0000-0000-000000000a05";
  const NCONTENT = "00000000-0000-0000-0000-000000000a06";
  const mealId = (u: string) => `00000000-0000-0000-0000-0000000040${u.slice(-2)}`;

  beforeAll(async () => {
    for (const u of [N1, N2, N3, NCOACH, NSUPPORT, NCONTENT]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'coach'),($2,'support'),($3,'content_manager')",
      [NCOACH, NSUPPORT, NCONTENT],
    );
    await db.query(
      "update public.profiles set coach_access_at = now() where user_id in ($1, $2)",
      [N1, N2],
    );
    for (const [u, share] of [
      [N1, true],
      [N2, false],
      [N3, true],
    ] as const) {
      await db.query(
        "insert into public.nutrition_profiles (user_id, daily_calorie_target, daily_protein_target, share_with_coach) values ($1, 1850, 110, $2)",
        [u, share],
      );
      await db.query(
        "insert into public.meal_logs (id, user_id, meal_date, meal_type, final_calories, final_protein_g) values ($1, $2, '2026-10-16', 'lunch', 810, 46)",
        [mealId(u), u],
      );
      await db.query(
        "insert into public.meal_items (meal_log_id, user_id, name, final_calories) values ($1, $2, 'Dal', 220)",
        [mealId(u), u],
      );
    }
  });

  const rows = (user: string, table: string) =>
    asUser(
      db,
      user,
      async () =>
        (await db.query(`select user_id from public.${table}`)).rows as {
          user_id: string;
        }[],
    );
  const tables = ["nutrition_profiles", "meal_logs", "meal_items"];

  it("lets a member see and change only their own nutrition", async () => {
    for (const t of tables)
      expect((await rows(N1, t)).map((r) => r.user_id)).toEqual([N1]);
    await asUser(db, N1, () =>
      db.query("update public.meal_logs set final_calories = 900 where user_id = $1", [
        N1,
      ]),
    );
    const other = await asUser(db, N1, () =>
      db.query(
        "update public.meal_logs set final_calories = 1 where user_id = $1 returning id",
        [N3],
      ),
    );
    expect(other.rows).toHaveLength(0);
    await expect(
      asUser(db, N1, () =>
        db.query(
          "insert into public.meal_logs (user_id, meal_date, meal_type) values ($1,'2026-10-16','lunch')",
          [N3],
        ),
      ),
    ).rejects.toThrow();
  });
  it("lets a coach read every member's nutrition", async () => {
    for (const t of tables)
      expect((await rows(NCOACH, t)).map((r) => r.user_id).sort()).toEqual(
        [N1, N2, N3].sort(),
      );
  });
  it("keeps support and content staff away from nutrition entirely", async () => {
    for (const u of [NSUPPORT, NCONTENT])
      for (const t of tables) expect(await rows(u, t)).toHaveLength(0);
  });
  it("never lets staff change a member's nutrition", async () => {
    const r = await asUser(db, NCOACH, () =>
      db.query(
        "update public.meal_logs set final_calories = 1 where user_id = $1 returning id",
        [N1],
      ),
    );
    expect(r.rows).toHaveLength(0);
    await expect(
      asUser(db, NCOACH, () =>
        db.query(
          "update public.nutrition_profiles set daily_calorie_target = 1200 where user_id = $1",
          [N1],
        ),
      ),
    ).resolves.toBeDefined();
    const t = (
      await db.query(
        "select daily_calorie_target from public.nutrition_profiles where user_id = $1",
        [N1],
      )
    ).rows[0] as { daily_calorie_target: number };
    expect(t.daily_calorie_target).toBe(1850);
  });
  it("removes everything when the account is deleted", async () => {
    await db.query("delete from auth.users where id = $1", [N3]);
    for (const t of [...tables, "meal_scans"]) {
      const n = (
        await db.query(`select count(*)::int as n from public.${t} where user_id = $1`, [
          N3,
        ])
      ).rows[0] as { n: number };
      expect(n.n).toBe(0);
    }
  });
});

describe("text messages (0031)", () => {
  const OWNER_T = "00000000-0000-0000-0000-000000000b01";
  const MEMBER_T = "00000000-0000-0000-0000-000000000b02";
  beforeAll(async () => {
    await addUser(db, OWNER_T);
    await addUser(db, MEMBER_T);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1, 'owner')",
      [OWNER_T],
    );
  });

  it("starts switched off with the default welcome text", async () => {
    const r = await db.query<{ enabled: boolean; welcome_body: string; codes: string[] }>(
      "select enabled, welcome_body, allowed_country_codes as codes from public.sms_settings",
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ enabled: false, codes: ["1"] });
    expect(r.rows[0]!.welcome_body).toMatch(/\{\{first_name\}\}/);
  });

  it("keeps the Twilio keys and the text log away from every browser session, staff included", async () => {
    await db.query(
      "update public.sms_settings set account_sid = $1, auth_token_enc = 'v1:x' where id = 1",
      [`AC${"a".repeat(32)}`],
    );
    await db.query(
      "insert into public.sms_messages (user_id, kind, to_masked, status) values ($1, 'welcome', '+1 ••• ••• 0123', 'sent')",
      [MEMBER_T],
    );
    for (const who of [MEMBER_T, OWNER_T]) {
      await asUser(db, who, async () => {
        expect((await db.query("select * from public.sms_settings")).rows).toHaveLength(
          0,
        );
        expect((await db.query("select * from public.sms_messages")).rows).toHaveLength(
          0,
        );
        await expect(
          db.query("update public.sms_settings set enabled = true where id = 1"),
        ).resolves.toMatchObject({ affectedRows: 0 });
        await expect(
          db.query(
            "insert into public.sms_messages (user_id, kind, to_masked, status) values ($1, 'test', 'x', 'sent')",
            [who],
          ),
        ).rejects.toThrow();
      });
    }
  });

  it("allows only one welcome text per member and checks the keys' shape", async () => {
    await expect(
      db.query(
        "insert into public.sms_messages (user_id, kind, to_masked, status) values ($1, 'welcome', 'x', 'sending')",
        [MEMBER_T],
      ),
    ).rejects.toThrow();
    await expect(
      db.query("update public.sms_settings set account_sid = 'SK123' where id = 1"),
    ).rejects.toThrow();
    await expect(
      db.query("update public.sms_settings set from_number = '6045550123' where id = 1"),
    ).rejects.toThrow();
    await expect(
      db.query("insert into public.sms_settings (id) values (2)"),
    ).rejects.toThrow();
  });

  it("deletes a member's text log with her account", async () => {
    await db.query("delete from auth.users where id = $1", [MEMBER_T]);
    const r = await db.query("select 1 from public.sms_messages where user_id = $1", [
      MEMBER_T,
    ]);
    expect(r.rows).toHaveLength(0);
  });
});

describe("call log and missed-workout texts (0032)", () => {
  const COACH_C = "00000000-0000-0000-0000-000000000c01";
  const SUPPORT_C = "00000000-0000-0000-0000-000000000c02";
  const MEMBER_C = "00000000-0000-0000-0000-000000000c03";
  beforeAll(async () => {
    for (const u of [COACH_C, SUPPORT_C, MEMBER_C]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'coach'),($2,'support')",
      [COACH_C, SUPPORT_C],
    );
  });

  it("lets coaches log calls as themselves and read them; members and support cannot", async () => {
    await asUser(db, COACH_C, async () => {
      await db.query(
        "insert into public.member_calls (user_id, called_by, outcome, note) values ($1, $2, 'no_answer', 'try after 5')",
        [MEMBER_C, COACH_C],
      );
      await expect(
        db.query(
          "insert into public.member_calls (user_id, called_by, outcome) values ($1, $2, 'talked')",
          [MEMBER_C, SUPPORT_C],
        ),
      ).rejects.toThrow();
      await expect(
        db.query(
          "insert into public.member_calls (user_id, called_by, outcome) values ($1, $2, 'emailed')",
          [MEMBER_C, COACH_C],
        ),
      ).rejects.toThrow();
      expect((await db.query("select * from public.member_calls")).rows).toHaveLength(1);
    });
    for (const who of [MEMBER_C, SUPPORT_C])
      await asUser(db, who, async () => {
        expect((await db.query("select * from public.member_calls")).rows).toHaveLength(
          0,
        );
        await expect(
          db.query(
            "insert into public.member_calls (user_id, called_by, outcome) values ($1, $2, 'talked')",
            [MEMBER_C, who],
          ),
        ).rejects.toThrow();
      });
  });

  it("adds the missed-workout text settings, off by default", async () => {
    const r = await db.query<{ nudge_enabled: boolean; a: number; e: number }>(
      "select nudge_enabled, nudge_after_days as a, nudge_every_days as e from public.sms_settings",
    );
    expect(r.rows[0]).toEqual({ nudge_enabled: false, a: 3, e: 7 });
    await expect(
      db.query("update public.sms_settings set nudge_after_days = 1 where id = 1"),
    ).rejects.toThrow();
    await db.query(
      "insert into public.sms_messages (user_id, kind, to_masked, status) values ($1, 'nudge', 'x', 'sent'), ($1, 'nudge', 'x', 'sent')",
      [MEMBER_C],
    );
  });

  it("deletes a member's calls with her account", async () => {
    await db.query("delete from auth.users where id = $1", [MEMBER_C]);
    expect(
      (await db.query("select 1 from public.member_calls where user_id = $1", [MEMBER_C]))
        .rows,
    ).toHaveLength(0);
  });
});

describe("one-training access (0033)", () => {
  const BUYER = "00000000-0000-0000-0000-000000000d01";
  const OTHER = "00000000-0000-0000-0000-000000000d02";
  const P_BOUGHT = "10000000-0000-0000-0000-0000000000d1";
  const P_NOT = "10000000-0000-0000-0000-0000000000d2";
  const S_BOUGHT = "20000000-0000-0000-0000-0000000000d1";
  const S_NOT = "20000000-0000-0000-0000-0000000000d2";
  beforeAll(async () => {
    for (const u of [BUYER, OTHER]) await addUser(db, u);
    await db.exec(`
      insert into public.programs (id, slug, title, access_level, published) values
        ('${P_BOUGHT}','bought-p','Bought training','member',true),
        ('${P_NOT}','other-p','Another member training','member',true);
      insert into public.program_sections (id, program_id, title) values
        ('${S_BOUGHT}','${P_BOUGHT}','Week 1'), ('${S_NOT}','${P_NOT}','Week 1');
      insert into public.lessons (id, section_id, title, instructions, access_override) values
        ('30000000-0000-0000-0000-0000000000d1','${S_BOUGHT}','Bought lesson','text',null),
        ('30000000-0000-0000-0000-0000000000d2','${S_BOUGHT}','Bought coach lesson','text','coach_only'),
        ('30000000-0000-0000-0000-0000000000d3','${S_BOUGHT}','Bought hidden lesson','text','hidden'),
        ('30000000-0000-0000-0000-0000000000d4','${S_NOT}','Other lesson','text',null);
      insert into public.program_grants (user_id, program_id) values ('${BUYER}','${P_BOUGHT}');
    `);
  });

  const lessonTitles = async (who: string) =>
    (
      await asUser(db, who, async () =>
        (
          await db.query<{ title: string }>(
            "select l.title from public.lessons l join public.program_sections s on s.id = l.section_id where s.program_id in ($1,$2)",
            [P_BOUGHT, P_NOT],
          )
        ).rows.map((r) => r.title),
      )
    ).sort();

  it("opens only the granted training's lessons (not hidden ones), never the rest of the library", async () => {
    expect(await lessonTitles(BUYER)).toEqual(["Bought coach lesson", "Bought lesson"]);
    expect(await lessonTitles(OTHER)).toEqual([]);
  });

  it("does not make her a member", async () => {
    const r = await asUser(
      db,
      BUYER,
      async () =>
        (await db.query<{ e: string }>("select public.current_entitlement() as e"))
          .rows[0],
    );
    expect(r?.e).not.toBe("ck_member");
  });

  it("lets her start the granted training but not another one", async () => {
    await asUser(db, BUYER, async () => {
      await db.query(
        "insert into public.program_enrollments (user_id, program_id) values ($1, $2)",
        [BUYER, P_BOUGHT],
      );
      await expect(
        db.query(
          "insert into public.program_enrollments (user_id, program_id) values ($1, $2)",
          [BUYER, P_NOT],
        ),
      ).rejects.toThrow();
    });
  });

  it("shows members only their own grants and lets nobody in the browser write them", async () => {
    await asUser(db, OTHER, async () => {
      expect((await db.query("select * from public.program_grants")).rows).toHaveLength(
        0,
      );
      await expect(
        db.query(
          "insert into public.program_grants (user_id, program_id) values ($1, $2)",
          [OTHER, P_NOT],
        ),
      ).rejects.toThrow();
    });
    await asUser(db, BUYER, async () => {
      expect((await db.query("select * from public.program_grants")).rows).toHaveLength(
        1,
      );
      await db.query("delete from public.program_grants");
    });
    expect(
      (await db.query("select 1 from public.program_grants where user_id = $1", [BUYER]))
        .rows,
    ).toHaveLength(1);
  });

  it("removes grants with the account", async () => {
    await db.query("delete from auth.users where id = $1", [BUYER]);
    expect(
      (await db.query("select 1 from public.program_grants where user_id = $1", [BUYER]))
        .rows,
    ).toHaveLength(0);
  });
});

describe('"Visible to all members" switch (0034)', () => {
  const MEMBER = "00000000-0000-0000-0000-000000000e01";
  const BUYER = "00000000-0000-0000-0000-000000000e02";
  const FREE = "00000000-0000-0000-0000-000000000e03";
  const P_SOLO = "10000000-0000-0000-0000-0000000000e1";
  const S_SOLO = "20000000-0000-0000-0000-0000000000e1";
  beforeAll(async () => {
    for (const u of [MEMBER, BUYER, FREE]) await addUser(db, u);
    await db.exec(`
      insert into public.memberships (user_id, provider, source, entitlement, status)
        values ('${MEMBER}','manual','manual','ck_member','active');
      insert into public.programs (id, slug, title, access_level, published, members_included)
        values ('${P_SOLO}','solo-p','Sold on its own','member',true,false);
      insert into public.program_sections (id, program_id, title) values ('${S_SOLO}','${P_SOLO}','Week 1');
      insert into public.lessons (id, section_id, title, instructions) values
        ('30000000-0000-0000-0000-0000000000e1','${S_SOLO}','Solo lesson','text');
      insert into public.program_grants (user_id, program_id) values ('${BUYER}','${P_SOLO}');
    `);
  });

  const sees = async (who: string) =>
    asUser(db, who, async () => ({
      programs: (await db.query("select 1 from public.programs where id = $1", [P_SOLO]))
        .rows.length,
      weeks: (
        await db.query("select 1 from public.program_sections where program_id = $1", [
          P_SOLO,
        ])
      ).rows.length,
      lessons: (
        await db.query("select 1 from public.lessons where section_id = $1", [S_SOLO])
      ).rows.length,
    }));

  it("shows it locked to CK Members and free members (0049), never its lessons", async () => {
    expect(await sees(MEMBER)).toEqual({ programs: 1, weeks: 1, lessons: 0 });
    expect(await sees(FREE)).toEqual({ programs: 1, weeks: 1, lessons: 0 });
  });

  it("shows and opens it for the person given it", async () => {
    expect(await sees(BUYER)).toEqual({ programs: 1, weeks: 1, lessons: 1 });
  });

  it("does not let a CK Member start it", async () => {
    await asUser(db, MEMBER, async () => {
      await expect(
        db.query(
          "insert into public.program_enrollments (user_id, program_id) values ($1, $2)",
          [MEMBER, P_SOLO],
        ),
      ).rejects.toThrow();
    });
  });

  it("keeps every training visible to all members by default", async () => {
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from public.programs where members_included = false",
    );
    expect(r.rows[0]?.n).toBe(1);
  });
});

describe("training emails (0035)", () => {
  const M = "00000000-0000-0000-0000-000000000f01";
  const P = "10000000-0000-0000-0000-0000000000f1";
  beforeAll(async () => {
    await addUser(db, M);
    await db.exec(`
      insert into public.programs (id, slug, title, access_level, published) values ('${P}','mail-p','Mail training','free',true);
      insert into public.program_emails (program_id, welcome_subject, welcome_body) values ('${P}','Hi','Body');
      insert into public.program_email_log (program_id, user_id) values ('${P}','${M}');
    `);
  });
  it("keeps the welcome text and send log away from members (server only)", async () => {
    await asUser(db, M, async () => {
      expect((await db.query("select * from public.program_emails")).rows).toHaveLength(
        0,
      );
      expect(
        (await db.query("select * from public.program_email_log")).rows,
      ).toHaveLength(0);
      await expect(
        db.query(
          "insert into public.program_email_log (program_id, user_id) values ($1, $2)",
          [P, M],
        ),
      ).rejects.toThrow();
    });
  });
  it("removes the log with the account", async () => {
    await db.query("delete from auth.users where id = $1", [M]);
    expect(
      (await db.query("select 1 from public.program_email_log where user_id = $1", [M]))
        .rows,
    ).toHaveLength(0);
  });
});

describe("CRM and bookings (0036)", () => {
  const M = "00000000-0000-0000-0000-000000000f11";
  const C = "20000000-0000-0000-0000-0000000000c1";
  beforeAll(async () => {
    await addUser(db, M);
    await db.exec(`
      insert into public.crm_contacts (id, user_id, first_name, email, stage) values ('${C}','${M}','Priya','priya@example.com','new');
      insert into public.crm_activities (contact_id, body) values ('${C}','Called her');
      insert into public.bookings (contact_id, starts_at, ends_at, email, manage_token)
        values ('${C}','2026-12-01T03:15:00Z','2026-12-01T03:30:00Z','priya@example.com','tok-1');
      insert into public.booking_availability (weekday, start_time, end_time) values (0,'19:00','20:00');
    `);
  });
  it("keeps contacts, notes, bookings and settings away from members (server only)", async () => {
    await asUser(db, M, async () => {
      for (const t of [
        "crm_contacts",
        "crm_activities",
        "bookings",
        "booking_settings",
        "booking_availability",
      ]) {
        expect((await db.query(`select * from public.${t}`)).rows).toHaveLength(0);
      }
      await expect(
        db.query(
          "insert into public.bookings (starts_at, ends_at, email, manage_token) values ('2026-12-02T03:15:00Z','2026-12-02T03:30:00Z','x@example.com','tok-x')",
        ),
      ).rejects.toThrow();
    });
  });
  it("lets a time be booked only once, but again after a cancellation", async () => {
    await expect(
      db.query(
        "insert into public.bookings (starts_at, ends_at, email, manage_token) values ('2026-12-01T03:15:00Z','2026-12-01T03:30:00Z','b@example.com','tok-2')",
      ),
    ).rejects.toThrow();
    await db.query(
      "update public.bookings set status = 'cancelled' where manage_token = 'tok-1'",
    );
    await db.query(
      "insert into public.bookings (starts_at, ends_at, email, manage_token) values ('2026-12-01T03:15:00Z','2026-12-01T03:30:00Z','b@example.com','tok-2')",
    );
  });
  it("keeps one settings row and one contact per email", async () => {
    expect((await db.query("select * from public.booking_settings")).rows).toHaveLength(
      1,
    );
    await expect(
      db.query("insert into public.crm_contacts (email) values ('PRIYA@example.com')"),
    ).rejects.toThrow();
  });
  it("keeps the contact but unlinks it when the account is deleted", async () => {
    await db.query("delete from auth.users where id = $1", [M]);
    const r = await db.query<{ user_id: string | null }>(
      "select user_id from public.crm_contacts where id = $1",
      [C],
    );
    expect(r.rows[0]?.user_id).toBeNull();
  });
});

describe("leads email, automations and Google link (0037)", () => {
  const M = "00000000-0000-0000-0000-000000000f21";
  const C = "20000000-0000-0000-0000-0000000000c2";
  const AU = "30000000-0000-0000-0000-0000000000a1";
  beforeAll(async () => {
    await addUser(db, M);
    await db.exec(`
      insert into public.crm_contacts (id, first_name, email, unsubscribed_at) values ('${C}','Lead','lead@example.com', null);
      insert into public.crm_automations (id, name, trigger_type, steps) values ('${AU}','Welcome','new_lead','[{"delay_days":0,"subject":"Hi","body":"x"}]');
      insert into public.crm_automation_runs (automation_id, contact_id, next_at) values ('${AU}','${C}', now());
      insert into public.google_calendar_link (id, email, refresh_token) values (1,'coach@example.com','v1:secret');
    `);
  });
  it("keeps automations, sends and the Google token away from members", async () => {
    await asUser(db, M, async () => {
      for (const t of [
        "crm_automations",
        "crm_automation_runs",
        "crm_campaign_sends",
        "google_calendar_link",
      ])
        expect((await db.query(`select * from public.${t}`)).rows).toHaveLength(0);
    });
  });
  it("lets a lead enter an automation only once and cleans up with the contact", async () => {
    await expect(
      db.query(
        "insert into public.crm_automation_runs (automation_id, contact_id) values ($1, $2)",
        [AU, C],
      ),
    ).rejects.toThrow();
    await db.query("delete from public.crm_contacts where id = $1", [C]);
    expect(
      (await db.query("select * from public.crm_automation_runs")).rows,
    ).toHaveLength(0);
  });
  it("keeps one Google link", async () => {
    await expect(
      db.query(
        "insert into public.google_calendar_link (id, refresh_token) values (2, 'x')",
      ),
    ).rejects.toThrow();
  });
});

describe("native push tokens (0038)", () => {
  const M = "00000000-0000-0000-0000-000000000f38";
  const T = "ab".repeat(32);
  beforeAll(async () => {
    await addUser(db, M);
    await db.query(
      "insert into public.native_push_tokens (token, user_id) values ($1, $2)",
      [T, M],
    );
  });
  it("keeps phone tokens server only, even from their owner", async () => {
    await asUser(db, M, async () => {
      expect(
        (await db.query("select * from public.native_push_tokens")).rows,
      ).toHaveLength(0);
      await expect(
        db.query(
          "insert into public.native_push_tokens (token, user_id) values ($1, $2)",
          ["cd".repeat(32), M],
        ),
      ).rejects.toThrow();
    });
  });
  it("rejects junk tokens and removes tokens with the account", async () => {
    await expect(
      db.query(
        "insert into public.native_push_tokens (token, user_id) values ('x', $1)",
        [M],
      ),
    ).rejects.toThrow();
    await db.query("delete from auth.users where id = $1", [M]);
    expect((await db.query("select * from public.native_push_tokens")).rows).toHaveLength(
      0,
    );
  });
});

describe("email tracking (0039)", () => {
  const M = "00000000-0000-0000-0000-000000000f39";
  beforeAll(async () => {
    await addUser(db, M);
    await db.query("insert into public.native_app_seen (user_id) values ($1)", [M]);
  });
  it("keeps app usage server only and removes it with the account", async () => {
    await asUser(db, M, async () => {
      expect((await db.query("select * from public.native_app_seen")).rows).toHaveLength(
        0,
      );
    });
    await db.query("delete from auth.users where id = $1", [M]);
    expect((await db.query("select * from public.native_app_seen")).rows).toHaveLength(0);
  });
});

describe("CK Food Scan (0030)", () => {
  const F1 = "00000000-0000-0000-0000-000000003001";
  const F2 = "00000000-0000-0000-0000-000000003002";
  const FCOACH = "00000000-0000-0000-0000-000000003003";
  const FSUPPORT = "00000000-0000-0000-0000-000000003004";

  beforeAll(async () => {
    for (const u of [F1, F2, FCOACH, FSUPPORT]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'coach'),($2,'support')",
      [FCOACH, FSUPPORT],
    );
    await db.query(
      "insert into public.food_products (barcode, name, kcal_100g, protein_100g, categories) values ('0068200010304', 'Greek yogurt', 59, 10.3, '{en:yogurts}')",
    );
    for (const u of [F1, F2])
      await db.query(
        "insert into public.food_scans (user_id, barcode) values ($1, '0068200010304')",
        [u],
      );
  });

  const scans = (user: string) =>
    asUser(
      db,
      user,
      async () =>
        (await db.query("select user_id from public.food_scans")).rows as {
          user_id: string;
        }[],
    );

  it("keeps the product cache server only (no member or staff access)", async () => {
    for (const u of [F1, FCOACH]) {
      const rows = await asUser(
        db,
        u,
        async () => (await db.query("select barcode from public.food_products")).rows,
      );
      expect(rows).toHaveLength(0);
      await expect(
        asUser(db, u, () =>
          db.query(
            "insert into public.food_products (barcode, name) values ('12345678', 'x')",
          ),
        ),
      ).rejects.toThrow();
    }
  });
  it("rejects barcodes that are not 8 to 14 digits", async () => {
    await expect(
      db.query("insert into public.food_products (barcode) values ('abc')"),
    ).rejects.toThrow();
    await expect(
      asUser(db, F1, () =>
        db.query("insert into public.food_scans (user_id, barcode) values ($1, '12')", [
          F1,
        ]),
      ),
    ).rejects.toThrow();
  });
  it("lets a member see, add and clear only her own scans", async () => {
    expect((await scans(F1)).map((r) => r.user_id)).toEqual([F1]);
    await expect(
      asUser(db, F1, () =>
        db.query(
          "insert into public.food_scans (user_id, barcode) values ($1, '12345678')",
          [F2],
        ),
      ),
    ).rejects.toThrow();
    const cleared = await asUser(db, F1, () =>
      db.query("delete from public.food_scans where user_id = $1 returning id", [F2]),
    );
    expect(cleared.rows).toHaveLength(0);
  });
  it("lets a coach read scans, never support staff", async () => {
    expect((await scans(FCOACH)).map((r) => r.user_id).sort()).toEqual([F1, F2].sort());
    expect(await scans(FSUPPORT)).toHaveLength(0);
  });
  it("removes scans when the account is deleted", async () => {
    await db.query("delete from auth.users where id = $1", [F2]);
    const n = (
      await db.query(
        "select count(*)::int as n from public.food_scans where user_id = $1",
        [F2],
      )
    ).rows[0] as { n: number };
    expect(n.n).toBe(0);
  });
});

describe("AI scan allowance (0042)", () => {
  const M1 = "00000000-0000-0000-0000-000000003101";
  const M2 = "00000000-0000-0000-0000-000000003102";
  const OWN = "00000000-0000-0000-0000-000000003103";
  const COACH = "00000000-0000-0000-0000-000000003104";

  beforeAll(async () => {
    for (const u of [M1, M2, OWN, COACH]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'owner'),($2,'coach')",
      [OWN, COACH],
    );
    await db.query(
      "insert into public.nutrition_scan_limits (user_id, daily_limit) values ($1, 20), ($2, null)",
      [M1, M2],
    );
  });

  const limits = (user: string) =>
    asUser(
      db,
      user,
      async () =>
        (await db.query("select user_id, daily_limit from public.nutrition_scan_limits"))
          .rows as { user_id: string; daily_limit: number | null }[],
    );

  it("lets a member see only her own allowance, and never change it", async () => {
    expect(await limits(M1)).toEqual([{ user_id: M1, daily_limit: 20 }]);
    await expect(
      asUser(db, M1, () =>
        db.query(
          "update public.nutrition_scan_limits set daily_limit = 100 where user_id = $1",
          [M1],
        ),
      ),
    ).resolves.toMatchObject({ affectedRows: 0 });
    await expect(
      asUser(db, M1, () =>
        db.query("delete from public.nutrition_scan_limits where user_id = $1", [M1]),
      ),
    ).resolves.toMatchObject({ affectedRows: 0 });
    await expect(
      asUser(db, M1, () =>
        db.query(
          "insert into public.nutrition_scan_limits (user_id, daily_limit) values ($1, 100)",
          [M1],
        ),
      ),
    ).rejects.toThrow();
  });
  it("lets owners read and change allowances, but not coaches", async () => {
    expect(await limits(OWN)).toHaveLength(2);
    expect(await limits(COACH)).toHaveLength(0);
    await expect(
      asUser(db, COACH, () =>
        db.query(
          "update public.nutrition_scan_limits set daily_limit = 50 where user_id = $1",
          [M1],
        ),
      ),
    ).resolves.toMatchObject({ affectedRows: 0 });
    await asUser(db, OWN, () =>
      db.query(
        "update public.nutrition_scan_limits set daily_limit = 30 where user_id = $1",
        [M1],
      ),
    );
    expect((await limits(M1))[0]?.daily_limit).toBe(30);
  });
  it("keeps allowances within 1 to 100 and removes them with the account", async () => {
    await expect(
      db.query(
        "update public.nutrition_scan_limits set daily_limit = 0 where user_id = $1",
        [M1],
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        "update public.nutrition_scan_limits set daily_limit = 101 where user_id = $1",
        [M1],
      ),
    ).rejects.toThrow();
    await db.query("delete from auth.users where id = $1", [M2]);
    const r = await db.query(
      "select 1 from public.nutrition_scan_limits where user_id = $1",
      [M2],
    );
    expect(r.rows).toHaveLength(0);
  });
});

describe("phone app status (0043)", () => {
  const M1 = "00000000-0000-0000-0000-000000003201";
  const COACH = "00000000-0000-0000-0000-000000003202";

  beforeAll(async () => {
    for (const u of [M1, COACH]) await addUser(db, u);
    await db.query("insert into public.staff_roles (user_id, role) values ($1,'coach')", [
      COACH,
    ]);
    await db.query(
      "insert into public.member_app_status (user_id, push_state, health_state) values ($1,'blocked','off')",
      [M1],
    );
  });

  const rows = (user: string) =>
    asUser(
      db,
      user,
      async () => (await db.query("select user_id from public.member_app_status")).rows,
    );

  it("is read by staff only, and written only by the server", async () => {
    expect(await rows(COACH)).toHaveLength(1);
    expect(await rows(M1)).toHaveLength(0);
    await expect(
      asUser(db, M1, () =>
        db.query(
          "update public.member_app_status set push_state = 'on' where user_id = $1",
          [M1],
        ),
      ),
    ).resolves.toMatchObject({ affectedRows: 0 });
  });
  it("rejects unknown states and goes with the account", async () => {
    await expect(
      db.query(
        "update public.member_app_status set push_state = 'maybe' where user_id = $1",
        [M1],
      ),
    ).rejects.toThrow();
    await db.query("delete from auth.users where id = $1", [M1]);
    expect(
      (await db.query("select 1 from public.member_app_status where user_id = $1", [M1]))
        .rows,
    ).toHaveLength(0);
  });
});

describe("Ask Coach (0044)", () => {
  const M1 = "00000000-0000-0000-0000-000000003301";
  const M2 = "00000000-0000-0000-0000-000000003302";
  const COACH = "00000000-0000-0000-0000-000000003303";
  const SUPPORT = "00000000-0000-0000-0000-000000003304";
  let convo = "";

  beforeAll(async () => {
    for (const u of [M1, M2, COACH, SUPPORT]) await addUser(db, u);
    await db.query("insert into public.staff_roles (user_id, role) values ($1,'coach')", [
      COACH,
    ]);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'support')",
      [SUPPORT],
    );
    convo = (
      await db.query<{ id: string }>(
        "insert into public.coach_conversations (user_id, title) values ($1,'Knees') returning id",
        [M1],
      )
    ).rows[0].id;
    await db.query(
      "insert into public.coach_messages (conversation_id, user_id, role, content) values ($1,$2,'user','My knee hurts')",
      [convo, M1],
    );
    await db.query(
      "insert into public.coach_memories (user_id, fact) values ($1,'Left knee pain')",
      [M1],
    );
    await db.query(
      "insert into public.coach_knowledge (title, body) values ('Studio hours','Mon-Fri')",
    );
  });

  const count = (user: string, table: string) =>
    asUser(
      db,
      user,
      async () => (await db.query(`select 1 from public.${table}`)).rows.length,
    );

  it("lets a member read only her own chats and memories, never the coaching notes", async () => {
    expect(await count(M1, "coach_messages")).toBe(1);
    expect(await count(M1, "coach_memories")).toBe(1);
    expect(await count(M2, "coach_messages")).toBe(0);
    expect(await count(M2, "coach_conversations")).toBe(0);
    expect(await count(M1, "coach_knowledge")).toBe(0);
  });
  it("lets coaches read chats and notes, but not support staff", async () => {
    expect(await count(COACH, "coach_messages")).toBe(1);
    expect(await count(COACH, "coach_knowledge")).toBe(1);
    expect(await count(SUPPORT, "coach_messages")).toBe(0);
  });
  it("lets nobody write directly, and removes everything with the account", async () => {
    await expect(
      asUser(db, M1, () =>
        db.query(
          "insert into public.coach_messages (conversation_id, user_id, role, content) values ($1,$2,'assistant','x')",
          [convo, M1],
        ),
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        "insert into public.coach_messages (conversation_id, user_id, role, content) values ($1,$2,'system','x')",
        [convo, M1],
      ),
    ).rejects.toThrow();
    await db.query("delete from auth.users where id = $1", [M1]);
    expect(
      (await db.query("select 1 from public.coach_messages where user_id = $1", [M1]))
        .rows,
    ).toHaveLength(0);
    expect(
      (await db.query("select 1 from public.coach_memories where user_id = $1", [M1]))
        .rows,
    ).toHaveLength(0);
  });
});

describe("Coach check-ins (0045)", () => {
  const M1 = "00000000-0000-0000-0000-000000003401";
  const M2 = "00000000-0000-0000-0000-000000003402";
  beforeAll(async () => {
    for (const u of [M1, M2]) await addUser(db, u);
    await db.query(
      "insert into public.coach_checkins (user_id, message, local_time, repeat) values ($1,'How did today go?','08:00','daily')",
      [M1],
    );
  });
  it("lets a member read only her own, writes only from the server, and checks the time", async () => {
    const mine = await asUser(
      db,
      M1,
      async () => (await db.query("select 1 from public.coach_checkins")).rows.length,
    );
    const theirs = await asUser(
      db,
      M2,
      async () => (await db.query("select 1 from public.coach_checkins")).rows.length,
    );
    expect([mine, theirs]).toEqual([1, 0]);
    await expect(
      asUser(db, M2, () =>
        db.query(
          "insert into public.coach_checkins (user_id, message, local_time) values ($1,'x','08:00')",
          [M2],
        ),
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        "insert into public.coach_checkins (user_id, message, local_time) values ($1,'x','8am')",
        [M2],
      ),
    ).rejects.toThrow();
  });
});

describe("WhatsApp inbox (0054)", () => {
  const OWNER = "00000000-0000-0000-0000-000000005401";
  const MEMBER = "00000000-0000-0000-0000-000000005402";

  beforeAll(async () => {
    for (const u of [OWNER, MEMBER]) await addUser(db, u);
    await db.query("insert into public.staff_roles (user_id, role) values ($1,'owner')", [
      OWNER,
    ]);
    const t = await db.query<{ id: string }>(
      "insert into public.whatsapp_threads (wa_id, name) values ('16045550123', 'Priya') returning id",
    );
    await db.query(
      "insert into public.whatsapp_messages (thread_id, wa_message_id, direction, body) values ($1, 'wamid.1', 'in', 'Hi')",
      [t.rows[0]!.id],
    );
  });

  it("starts switched off with a random verify word", async () => {
    const r = await db.query<{ enabled: boolean; verify_token: string }>(
      "select enabled, verify_token from public.whatsapp_settings",
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.enabled).toBe(false);
    expect(r.rows[0]!.verify_token).toMatch(/^[0-9a-f]{32}$/);
  });

  it("keeps keys, chats and messages away from every browser session, staff included", async () => {
    for (const who of [MEMBER, OWNER])
      await asUser(db, who, async () => {
        for (const tbl of ["whatsapp_settings", "whatsapp_threads", "whatsapp_messages"])
          expect((await db.query(`select * from public.${tbl}`)).rows).toHaveLength(0);
        await expect(
          db.query("update public.whatsapp_settings set enabled = true where id = 1"),
        ).resolves.toMatchObject({ affectedRows: 0 });
        await expect(
          db.query("insert into public.whatsapp_threads (wa_id) values ('16045550999')"),
        ).rejects.toThrow();
      });
  });

  it("saves each WhatsApp message once and checks the ids' shape", async () => {
    const t = await db.query<{ id: string }>(
      "select id from public.whatsapp_threads limit 1",
    );
    await expect(
      db.query(
        "insert into public.whatsapp_messages (thread_id, wa_message_id, direction) values ($1, 'wamid.1', 'in')",
        [t.rows[0]!.id],
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        "update public.whatsapp_settings set phone_number_id = 'abc' where id = 1",
      ),
    ).rejects.toThrow();
    await expect(
      db.query("insert into public.whatsapp_threads (wa_id) values ('+1604')"),
    ).rejects.toThrow();
  });
});

describe("knowledge base, Assistant learning and staff-only settings (0055)", () => {
  const OWNER = "00000000-0000-0000-0000-000000005501";
  const COACH = "00000000-0000-0000-0000-000000005502";
  const MEMBER = "00000000-0000-0000-0000-000000005503";

  beforeAll(async () => {
    for (const u of [OWNER, COACH, MEMBER]) await addUser(db, u);
    await db.query(
      "insert into public.staff_roles (user_id, role) values ($1,'owner'), ($2,'coach')",
      [OWNER, COACH],
    );
    await db.query(
      `insert into public.app_settings (key, value) values ('assistant_inbox', '[]'), ('daily_goals', '{}')
       on conflict (key) do nothing`,
    );
    await db.query(
      "insert into public.kb_guides (slug, place, title, steps) values ('waiver', 'start', 'Print a waiver', array['Press Print'])",
    );
    await db.query(
      "insert into public.assistant_feedback (kind, question, question_key) values ('question', 'How do I print a waiver?', 'print waiver')",
    );
    await db.query("insert into public.assistant_reviews (week) values ('2026-12-14')");
  });

  it("lets members read the settings the app needs, and not what the team's tools keep", async () => {
    for (const who of [MEMBER, COACH])
      await asUser(db, who, async () => {
        const r = await db.query<{ key: string }>("select key from public.app_settings");
        const keys = r.rows.map((x) => x.key);
        expect(keys).toContain("daily_goals");
        expect(keys).not.toContain("assistant_inbox");
      });
    await asUser(db, OWNER, async () => {
      const r = await db.query<{ key: string }>("select key from public.app_settings");
      expect(r.rows.map((x) => x.key)).toContain("assistant_inbox");
    });
  });

  it("keeps guides and what the Assistant learned on the server", async () => {
    for (const who of [MEMBER, COACH, OWNER])
      await asUser(db, who, async () => {
        for (const t of ["kb_guides", "assistant_feedback", "assistant_reviews"])
          expect((await db.query(`select * from public.${t}`)).rows).toHaveLength(0);
        await expect(
          db.query(
            "insert into public.kb_guides (slug, place, title) values ('x', 'start', 'X y z')",
          ),
        ).rejects.toThrow();
      });
  });

  it("keeps one open row for the same question", async () => {
    await expect(
      db.query(
        "insert into public.assistant_feedback (kind, question, question_key) values ('question', 'Print waivers?', 'print waiver')",
      ),
    ).rejects.toThrow();
  });
});
