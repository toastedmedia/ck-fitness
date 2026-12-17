/** Marketing emails written in the admin. Pure functions so the preview and the real send are identical. */
import { WHATSAPP_BUTTON, WHATSAPP_TEXT } from "./contact";
import { smallCentsHtml } from "./price-text";

export interface Campaign {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  imageUrl?: string | null;
  ctaLabel: string;
  ctaUrl: string;
  /** Optional second, lighter button under the main one (for example "Add to Google Calendar"). */
  cta2?: { label: string; url: string } | null;
}
export type Block =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "h"; text: string }
  | { type: "offer"; label: string; big: string; line: string; code: string }
  | { type: "cards"; items: { title: string; text: string }[] };

/**
 * Blank line = new section. "- " lines = a list, "## " = a section title, a section starting with
 * "::offer" = a highlighted box (label, big words, small line, "code: X"), and "::cards" = up to three
 * small cards, one "Title | text" per line. Everything else is a paragraph.
 */
export function campaignBlocks(body: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of body.replace(/\r/g, "").split(/\n{2,}/)) {
    let lines = chunk
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines[0]?.startsWith("## ")) {
      blocks.push({ type: "h", text: lines[0].slice(3).trim() });
      lines = lines.slice(1);
    }
    if (!lines.length) continue;
    const kind = lines[0]!.toLowerCase();
    if (kind === "::offer") {
      const code =
        lines
          .find((l) => /^code:/i.test(l))
          ?.slice(5)
          .trim() ?? "";
      const words = lines.slice(1).filter((l) => !/^code:/i.test(l));
      const [label, big, ...rest] = words.length > 1 ? words : ["", ...words];
      if (big || code)
        blocks.push({
          type: "offer",
          label: label ?? "",
          big: big ?? "",
          line: rest.join(" "),
          code,
        });
    } else if (kind === "::cards") {
      const items = lines
        .slice(1, 4)
        .map((l) => {
          const [title = "", ...text] = l.split("|");
          return { title: title.trim(), text: text.join("|").trim() };
        })
        .filter((i) => i.title || i.text);
      if (items.length) blocks.push({ type: "cards", items });
    } else if (lines.every((l) => l.startsWith("- "))) {
      blocks.push({ type: "ul", items: lines.map((l) => l.slice(2).trim()) });
    } else blocks.push({ type: "p", text: lines.join(" ") });
  }
  return blocks;
}

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const NAVY = "#1b1b36";
const GOLD = "#c8a84b";
const SOFT = "#f6f3ea";

function blockHtml(b: Block, text: (s: string) => string): string {
  switch (b.type) {
    case "p":
      return `<p style="margin:0 0 16px">${text(b.text)}</p>`;
    case "h":
      return `<h2 style="margin:28px 0 12px;font-size:19px;line-height:1.25;letter-spacing:1px;text-transform:uppercase;color:${NAVY}">${text(b.text)}</h2>`;
    case "ul":
      return `<table role="presentation" width="100%" style="margin:0 0 20px;background:${SOFT};border-radius:16px;text-align:left"><tr><td style="padding:14px 18px 6px">${b.items
        .map(
          (i) =>
            `<table role="presentation" width="100%" style="margin:0 0 8px"><tr><td width="24" valign="top" style="color:${GOLD};font-weight:bold">&#10003;</td><td style="font-size:15px;line-height:1.45">${text(i)}</td></tr></table>`,
        )
        .join("")}</td></tr></table>`;
    case "offer":
      return `<table role="presentation" width="100%" style="margin:4px 0 22px;background:#f4e6b0;border-radius:18px"><tr><td style="padding:22px 18px;text-align:center">${
        b.label
          ? `<div style="font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">${text(b.label)}</div>`
          : ""
      }${
        b.big
          ? `<div style="font-size:32px;line-height:1.15;font-weight:bold;text-transform:uppercase;margin:6px 0">${text(b.big)}</div>`
          : ""
      }${b.line ? `<div style="font-size:14px">${text(b.line)}</div>` : ""}${
        b.code
          ? `<div style="display:inline-block;margin-top:12px;padding:9px 18px;border:2px dashed ${NAVY};border-radius:10px;font-size:17px;font-weight:bold;letter-spacing:3px">${text(b.code)}</div>`
          : ""
      }</td></tr></table>`;
    case "cards": {
      // A long word in a title ("Transformation") would be cut in a third of a phone's width, so
      // those cards go one under the other. Otherwise side by side, on phones too.
      const wide = b.items.some((i) =>
        i.title.split(/[\s-]+/).some((w) => w.length > 10),
      );
      return `<div style="margin:4px 0 18px;font-size:0;text-align:center">${b.items
        .map(
          (i) =>
            `<div style="display:${wide ? "block" : "inline-block"};vertical-align:top;${wide ? "margin:0 0 8px" : "width:31%;margin:0 1% 8px"};background:${SOFT};border-radius:14px"><div style="padding:14px ${wide ? 14 : 6}px"><div style="font-size:${wide ? 14 : 13}px;line-height:1.3;font-weight:bold;text-transform:uppercase">${text(i.title)}</div><div style="margin-top:${wide ? 4 : 6}px;font-size:${wide ? 13 : 12}px;line-height:1.45;color:#4a4d66">${text(i.text)}</div></div></div>`,
        )
        .join("")}</div>`;
    }
  }
}

function blockText(b: Block, text: (s: string) => string): string {
  switch (b.type) {
    case "p":
      return text(b.text);
    case "h":
      return text(b.text).toUpperCase();
    case "ul":
      return b.items.map((i) => `- ${text(i)}`).join("\n");
    case "offer":
      return [b.label, b.big, b.line, b.code ? `Code: ${b.code}` : ""]
        .filter(Boolean)
        .map(text)
        .join("\n");
    case "cards":
      return b.items.map((i) => text(`${i.title}: ${i.text}`)).join("\n");
  }
}

/** A button link must be https, or a path inside the app. Anything else (like javascript:) is dropped. */
export function safeCtaUrl(url: string, siteUrl: string): string | null {
  const u = url.trim();
  if (!u) return null;
  if (u.startsWith("/") && !u.startsWith("//"))
    return `${siteUrl.replace(/\/$/, "")}${u}`;
  return /^https:\/\/[^\s]+$/i.test(u) ? u : null;
}

const fill = (s: string, name: string) => s.replace(/\{\{\s*name\s*\}\}/gi, name);

export function renderCampaign(
  c: Campaign,
  data: { name?: string; email?: string },
  opts: {
    siteUrl: string;
    unsubscribeUrl?: string;
    /** Why she gets this email (footer). Defaults to the offers-and-news wording. */
    reason?: string;
    /** Postal address shown in the footer (required by Canada's anti-spam law). */
    mailingAddress?: string;
  },
): { subject: string; html: string; text: string } {
  const name = (data.name ?? "").trim() || "there";
  // {{email}} in the button link becomes her own address (for a sign-up link with her email filled in).
  const ctaUrl = c.ctaUrl.replace(
    /\{\{\s*email\s*\}\}/gi,
    encodeURIComponent((data.email ?? "").trim().toLowerCase()),
  );
  const url = c.ctaLabel.trim() ? safeCtaUrl(ctaUrl, opts.siteUrl) : null;
  const blocks = campaignBlocks(c.body);
  const parts = blocks.map((x) =>
    blockHtml(x, (t) => smallCentsHtml(esc(fill(t, name)))),
  );
  // The picture sits in the middle of the email (after the greeting and first lines), smaller than
  // the card and with curved corners. "data:image" is the editor's preview of a file not saved yet.
  if (
    c.imageUrl &&
    /^(https:\/\/|data:image\/(gif|png|jpeg|webp);base64,)/.test(c.imageUrl)
  )
    parts.splice(
      Math.min(2, parts.length),
      0,
      `<p style="margin:4px 0 20px;text-align:center"><img src="${esc(c.imageUrl)}" alt="" width="360" style="display:inline-block;width:100%;max-width:360px;height:auto;border:0;border-radius:18px" /></p>`,
    );
  const body = parts.join("");
  const cta = url
    ? `<p style="margin:8px 0 24px"><a href="${esc(url)}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;letter-spacing:1px;text-transform:uppercase;padding:15px 24px;border-radius:999px">${esc(c.ctaLabel.trim())}</a></p>`
    : "";
  const url2 = c.cta2?.label.trim() ? safeCtaUrl(c.cta2.url, opts.siteUrl) : null;
  const cta2 = url2
    ? `<p style="margin:-12px 0 24px"><a href="${esc(url2)}" style="display:inline-block;background:#ffffff;color:${NAVY};border:2px solid ${NAVY};text-decoration:none;font-weight:bold;font-size:13px;letter-spacing:1px;text-transform:uppercase;padding:12px 22px;border-radius:999px">${esc(c.cta2!.label.trim())}</a></p>`
    : "";
  const reason =
    opts.reason ?? "You are getting this because you chose to receive offers and news.";
  const unsub = opts.unsubscribeUrl
    ? `<br />${esc(reason)} <a href="${esc(opts.unsubscribeUrl)}" style="color:#5b6075">Unsubscribe</a>`
    : opts.reason
      ? `<br />${esc(opts.reason)}`
      : "";
  const postal = (opts.mailingAddress ?? "").trim();
  const sender = postal
    ? `Chardikala Fitness & Performance, ${postal.replace(/[.\s]+$/, "")}.`
    : "Chardikala Fitness & Performance, Surrey, British Columbia, Canada.";
  const heading = c.heading.trim()
    ? `<h1 style="margin:0 0 10px;font-size:29px;line-height:1.15;letter-spacing:0.5px;text-transform:uppercase;color:${NAVY}">${esc(fill(c.heading, name))}</h1><div style="width:48px;height:3px;background:${GOLD};margin:0 auto 22px;font-size:0">&nbsp;</div>`
    : "";
  const html = `<!doctype html><html><head><meta name="color-scheme" content="light only" /><meta name="supported-color-schemes" content="light" /></head><body style="margin:0;background:#efece3"><span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(fill(c.preheader, name))}</span>
<div style="background:#efece3;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:24px;overflow:hidden">
<tr><td style="background:${NAVY};padding:22px 24px;text-align:center"><div style="color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:3px;text-transform:uppercase">Chardikala Fitness</div><div style="color:${GOLD};font-size:10px;letter-spacing:3px;text-transform:uppercase;font-weight:bold;margin-top:6px">&amp; Performance</div></td></tr>
<tr><td style="padding:30px 24px 4px;color:${NAVY};font-size:16px;line-height:1.6;text-align:center;word-break:break-word;overflow-wrap:anywhere">${heading}${body}${cta}${cta2}</td></tr>
<tr><td style="padding:0 24px 20px;text-align:center">${WHATSAPP_BUTTON}</td></tr>
</table>
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto"><tr><td style="padding:16px 24px;text-align:center;color:#5b6075;font-size:12px;line-height:1.6">${esc(sender)} Questions? Reply to this email.${unsub}</td></tr></table>
</div></body></html>`;
  const text = [
    c.heading.trim() ? fill(c.heading, name) : "",
    "",
    ...blocks.map((b) => blockText(b, (t) => fill(t, name))),
    ...(url ? ["", `${c.ctaLabel.trim()}: ${url}`] : []),
    ...(url2 ? [`${c.cta2!.label.trim()}: ${url2}`] : []),
    "",
    WHATSAPP_TEXT,
    sender,
    ...(opts.unsubscribeUrl ? [`Unsubscribe: ${opts.unsubscribeUrl}`] : []),
  ].join("\n");
  return { subject: fill(c.subject, name), html, text };
}

/** Starting points for the Create email screen. Words in [square brackets] are for you to replace. */
export const CAMPAIGN_PRESETS: {
  key: string;
  label: string;
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
}[] = [
  {
    key: "setup",
    label: "Finish your setup",
    subject: "{{name}}, you're 2 minutes away from your plan",
    preheader: "Answer a few quick questions and your first workout is ready.",
    heading: "Let's finish setting you up",
    body: "Hi {{name}}, you created your Chardikala Fitness account, but your setup is not finished yet.\n\nIt takes about 2 minutes:\n\n- Tell us your goal and how often you can train\n- Let us know about any injuries, pregnancy or postpartum\n- Pick your food preference for your meal plan\n\nAs soon as you finish, your first workout and your daily routine are ready on Home.",
    ctaLabel: "Finish my setup",
    ctaUrl: "/onboarding",
  },
  {
    key: "diet",
    label: "Diet plan",
    subject: "{{name}}, your simple eating plan is here",
    preheader: "Easy meals that fit around your training.",
    heading: "Eat well without the stress",
    body: "Hi {{name}}, training works best when your eating supports it. We put together a simple plan you can actually follow.\n\n- [Meal idea or benefit 1]\n- [Meal idea or benefit 2]\n- [Meal idea or benefit 3]\n\nYou do not need to be perfect. Start with one change this week.",
    ctaLabel: "Get the plan",
    ctaUrl: "/programs",
  },
  {
    key: "promo",
    label: "Limited-time promo",
    subject: "{{name}}, this week only: [your offer]",
    preheader: "A limited-time offer for our members.",
    heading: "[Your offer], this week only",
    body: "Hi {{name}}, for a short time we are offering [describe the offer clearly: what you get, the price or discount, and the end date].\n\nIf you have been thinking about it, this is a great moment to start.\n\nOffer ends [date].",
    ctaLabel: "See the offer",
    ctaUrl: "https://chardikalafitness.com",
  },
  {
    key: "winter",
    label: "Winter offer",
    subject: "Stay strong this winter, {{name}}",
    preheader: "Keep your routine going when it gets cold.",
    heading: "Winter is for building strength",
    body: "Hi {{name}}, shorter days make it easy to skip training. That is exactly why a plan helps.\n\n- [Winter benefit or offer 1]\n- [Winter benefit or offer 2]\n\n[Add any winter offer details and the end date here.]",
    ctaLabel: "Keep going",
    ctaUrl: "/home",
  },
  {
    key: "training",
    label: "New training",
    subject: "New training: [name of the training]",
    preheader: "A new training is ready for you.",
    heading: "New: [name of the training]",
    body: "Hi {{name}}, a new training just landed.\n\n[Two or three sentences about who it is for and what they will do.]",
    ctaLabel: "Take a look",
    ctaUrl: "/programs",
  },
  {
    key: "news",
    label: "News or motivation",
    subject: "A note from Chardikala Fitness",
    preheader: "A short update from your coaches.",
    heading: "A quick note from us",
    body: "Hi {{name}},\n\n[Write your message here. Keep it short and warm.]\n\nWith care,\nThe Chardikala Fitness team",
    ctaLabel: "",
    ctaUrl: "",
  },
];

/** Puts the training's name into a welcome or announcement text ({{training}}). */
export const fillTraining = (s: string, title: string) =>
  s.replace(/\{\{\s*training\s*\}\}/gi, title);

/** Starting text for a training's welcome email (owners edit it in Admin -> training -> Emails). */
export const TRAINING_WELCOME_DEFAULT = {
  subject: "Welcome to {{training}}, {{name}}!",
  heading: "Congratulations and welcome to {{training}}",
  body: "Hi {{name}},\n\nCongratulations and welcome to {{training}}! We are so happy to have you with us.\n\n- Open the Chardikala Fitness app and tap Trainings to find it\n- Start with the first lesson and go at your own pace\n- Reply to this email any time if you have a question\n\nWe will be cheering you on every step of the way.",
};

/** Starting text for announcing a training (new training or newly opened to a group). */
export const TRAINING_ANNOUNCE_DEFAULT = {
  subject: "New in the app: {{training}}",
  heading: "{{training}} is here",
  body: "Hi {{name}},\n\nWe just added {{training}} to the Chardikala Fitness app and we would love for you to try it.\n\nOpen the app, tap Trainings and start whenever you are ready.",
};

/* ------------------------------------------------------------------ block editor */
/** One block in the email editor. The email body is still plain text, so old emails keep working. */
export type EditorBlock =
  | { kind: "text"; text: string }
  | { kind: "title"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "offer"; label: string; big: string; line: string; code: string }
  | { kind: "cards"; items: { title: string; text: string }[] };

/** Turns an email body into editor blocks (same rules as the email itself). */
export function bodyToEditorBlocks(body: string): EditorBlock[] {
  const out: EditorBlock[] = [];
  for (const b of campaignBlocks(body)) {
    if (b.type === "p") out.push({ kind: "text", text: b.text });
    else if (b.type === "h") out.push({ kind: "title", text: b.text });
    else if (b.type === "ul") out.push({ kind: "list", items: b.items });
    else if (b.type === "offer")
      out.push({ kind: "offer", label: b.label, big: b.big, line: b.line, code: b.code });
    else out.push({ kind: "cards", items: b.items });
  }
  return out;
}

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

/** Turns editor blocks back into the email body text. Empty blocks are dropped. */
export function editorBlocksToBody(blocks: EditorBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.kind === "text") {
      const t = oneLine(b.text);
      if (t)
        parts.push(
          t.startsWith("::") || t.startsWith("## ") || t.startsWith("- ")
            ? ` ${t}`.trim() && `​${t}`
            : t,
        );
    } else if (b.kind === "title") {
      const t = oneLine(b.text);
      if (t) parts.push(`## ${t}`);
    } else if (b.kind === "list") {
      const items = b.items.map(oneLine).filter(Boolean);
      if (items.length) parts.push(items.map((i) => `- ${i}`).join("\n"));
    } else if (b.kind === "offer") {
      if (b.big.trim() || b.code.trim())
        parts.push(
          [
            "::offer",
            oneLine(b.label) || "Offer",
            oneLine(b.big),
            oneLine(b.line),
            b.code.trim() ? `code: ${b.code.trim()}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        );
    } else {
      const items = b.items
        .slice(0, 3)
        .map((i) => ({
          title: oneLine(i.title).replace(/\|/g, "/"),
          text: oneLine(i.text),
        }))
        .filter((i) => i.title || i.text);
      if (items.length)
        parts.push(["::cards", ...items.map((i) => `${i.title} | ${i.text}`)].join("\n"));
    }
  }
  return parts.join("\n\n");
}

/** Day each step of an automation goes out, counting the waits ("delay_days") one after another. */
export function automationDays(steps: { delay_days?: number | null }[]): number[] {
  let day = 0;
  return steps.map((s) => (day += Math.max(0, Number(s.delay_days) || 0)));
}
