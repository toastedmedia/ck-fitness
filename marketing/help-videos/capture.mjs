// Films the how-to screens: opens the dev preview (/dev/how) at phone size in Chrome, taps through
// each step, and saves a sharp screenshot per step (with a tap ring where the finger goes).
// Run: BASE=http://localhost:3123 node marketing/help-videos/capture.mjs   (next dev running, no env needed)
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE ?? "http://localhost:3123";
const OUT = join(here, "frames");

const ANSWER = `Simran, your last weigh-in was **74 kg**, so aim for about **90 to 110 g of protein a day**. That keeps your muscle while you lose fat, and it keeps you full.

Easy wins for you:
- Paneer bhurji or eggs at breakfast
- Dal and dahi with lunch
- Chole or tofu sabzi at dinner

Want me to plan tomorrow's meals around your training day?
>> Plan tomorrow's meals
>> Best vegetarian protein?`;

async function ring(page, box) {
  if (!box) return;
  await page.evaluate(({ x, y }) => {
    const d = document.createElement("div");
    d.id = "__tap";
    Object.assign(d.style, {
      position: "fixed", left: `${x - 26}px`, top: `${y - 26}px`, width: "52px", height: "52px",
      borderRadius: "999px", border: "4px solid #c9a84c", background: "rgba(201,168,76,0.25)",
      zIndex: "99999", pointerEvents: "none",
    });
    document.body.appendChild(d);
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}
const unring = (page) => page.evaluate(() => document.getElementById("__tap")?.remove());

const VIDEOS = {
  plan: {
    url: "/dev/how?screen=plan",
    steps: [
      { caption: "Open My Week from the bottom bar", tap: 'nav[aria-label="Main"] a[href="/accountability"]', click: false },
      { caption: "In My plan, tap the days that suit you", tap: 'button[aria-pressed]:has-text("Fri")', before: async (p) => p.locator("text=My plan").first().scrollIntoViewIfNeeded() },
      { caption: "Use − and + for workouts a week", tap: 'button[aria-label="One fewer workout"]' },
      { caption: "Pick your reminder time", tap: 'input[name="time"]', click: false },
      { caption: "Tap Save my plan. Done!", tap: 'button:has-text("Save my plan")', click: false },
    ],
  },
  bmi: {
    url: "/dev/how?screen=bmi",
    steps: [
      { caption: "Your BMI is on Home and Progress" },
      { caption: "Tap any colour to see what it means", tap: 'button[aria-label^="Healthy:"]' },
      { caption: "See a healthy weight for your height", tap: 'button[aria-label^="Overweight:"]' },
      { caption: "Tap “What should I do?”", tap: 'button:has-text("What should I do?")' },
      { caption: "Your next three steps", before: async (p) => p.mouse.wheel(0, 380) },
    ],
  },
  missed: {
    url: "/dev/how?screen=missed",
    steps: [
      { caption: "In This week, tap the day with the mark", tap: 'button[role="tab"][aria-label^="Tuesday"]' },
      { caption: "Tap Move it", tap: 'a:has-text("Move it")', click: false },
      { caption: "Choose Reschedule, Rest or Skip", tap: 'button:has-text("Reschedule")', click: false, before: async (p) => p.locator("#missed").scrollIntoViewIfNeeded() },
    ],
  },
  coach: {
    url: "/dev/how?screen=coach",
    steps: [
      { caption: "Tap Ask Coach on any page", tap: "button.ask-coach-bar" },
      { caption: "A chat opens right there", wait: 900 },
      { caption: "Ask anything, or tap a suggestion", tap: 'button:has-text("How much protein")' },
      { caption: "Coach knows your plan and progress", wait: 2200 },
      { caption: "Tap a quick reply to keep going", tap: 'button:has-text("Plan tomorrow")', click: false },
    ],
  },
};

const only = process.argv[2];
const browser = await chromium.launch({ channel: "chrome", headless: true });
for (const [name, v] of Object.entries(VIDEOS)) {
  if (only && only !== name) continue;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.route("**/api/coach/state**", (r) =>
    r.fulfill({ json: { access: "open", firstName: "Simran", consent: true, left: null, chats: [], conversationId: null, messages: [], starters: ["What should I do today?", "How much protein should I eat to lose fat?", "How does my period affect my workouts?"] } }),
  );
  await page.route("**/api/coach/chat", async (r) => {
    const lines = [JSON.stringify({ t: "start", conversationId: "demo" }), JSON.stringify({ t: "status", text: "Checking your progress" })];
    for (let i = 0; i < ANSWER.length; i += 40) lines.push(JSON.stringify({ t: "delta", text: ANSWER.slice(i, i + 40) }));
    lines.push(JSON.stringify({ t: "done", id: null, conversationId: "demo" }));
    await r.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson" }, body: lines.join("\n") + "\n" });
  });
  await page.goto(BASE + v.url, { waitUntil: "networkidle" });
  // Hide the Next.js dev badge.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(900);
  const dir = join(OUT, name);
  mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const s of v.steps) {
    if (s.before) await s.before(page);
    await page.waitForTimeout(350);
    const el = s.tap ? page.locator(s.tap).first() : null;
    const box = el ? await el.boundingBox() : null;
    if (s.tap && !box) console.warn(`${name}: not found ${s.tap}`);
    await ring(page, box);
    await page.screenshot({ path: join(dir, `${String(++n).padStart(2, "0")}.png`) });
    await unring(page);
    if (el && box && s.click !== false) await el.click();
    await page.waitForTimeout(s.wait ?? 700);
    // After a tap, show its result as the next frame of the same step.
    if (el && box && s.click !== false) await page.screenshot({ path: join(dir, `${String(n).padStart(2, "0")}b.png`) });
  }
  await ctx.close();
  console.log(`${name}: ${n} steps`);
}
await browser.close();
