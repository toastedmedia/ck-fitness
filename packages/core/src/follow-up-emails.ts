/** Ready-written follow-up emails for an app invite, one per result group (Didn't open, ...). */
export interface FollowUpEmail {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
}

/** The result groups that get a follow-up button, in the order they are shown. */
export const FOLLOW_UP_GROUPS = [
  "not_opened",
  "opened_no_click",
  "clicked_no_join",
  "quiet",
] as const;
export type FollowUpGroup = (typeof FOLLOW_UP_GROUPS)[number];

type Words = Omit<FollowUpEmail, "ctaUrl">;

const WORDS: Record<FollowUpGroup, Words> = {
  // They never saw the first email: lead with the workout, not the app.
  not_opened: {
    subject: "{{name}}, a free workout from Coach Chanveer",
    preheader: "Beginner friendly. Do it at home.",
    heading: "A workout, on us",
    body: "Hi {{name}},\n\nIf starting again feels like the hardest part, let us make it easier.\n\nCoach Chanveer's beginner workouts are waiting for you, free:\n\n- Two guided workouts you can do at home\n- Every move shown to you, step by step\n- Go at your own pace, even if it has been years\n\nNo credit card needed. Use this same email to sign up.",
    ctaLabel: "Get my free workouts",
  },
  // They read it and did nothing: answer the questions that stop people.
  opened_no_click: {
    subject: "Not sure if it's for you, {{name}}?",
    preheader: "Quick answers to the things women ask us most.",
    heading: "Is this for me?",
    body: "Hi {{name}},\n\nThinking about the Chardikala Fitness app? Here are the questions we hear most.\n\n## Is it really free?\nYes. The beginner workouts, your daily plan and progress tracking are free. No credit card.\n\n## What if I've never worked out?\nThat is who we made Start Here for. Coach Chanveer shows you every move.\n\n## Do I need an iPhone?\nNo. On Android or a computer, it opens in your browser.\n\nStill have a question? Message us on WhatsApp below.",
    ctaLabel: "Try it free",
  },
  // They went to the sign-up page: help them finish.
  clicked_no_join: {
    subject: "{{name}}, can we help you finish signing up?",
    preheader: "It takes about two minutes, and we are here if you get stuck.",
    heading: "You're almost there",
    body: "Hi {{name}},\n\nIt looks like you started to check out the app, but we don't see an account with this email yet.\n\nIf something got in the way, this may help:\n\n- Started already? Look for our confirmation email, and check your spam folder too\n- Haven't started? The button below fills in your email for you\n- Still stuck? Message us on WhatsApp and a real person will help\n\nAlready signed up with another email? You're all set.",
    ctaLabel: "Finish my free account",
  },
  // Everyone who has not joined, in one email.
  quiet: {
    subject: "One small start this week, {{name}}?",
    preheader: "You don't need a perfect plan. Just a first step.",
    heading: "Start small",
    body: "Hi {{name}},\n\nYou don't need a perfect week, a gym or a new diet to begin. You just need one first step.\n\nHere is an easy one:\n\n- Open your free account\n- Press play on Start Here, our beginner workout\n- Follow Coach Chanveer, at your own pace\n\nThat's it. One workout, and you've started.",
    ctaLabel: "Start for free",
  },
};

export const isFollowUpGroup = (g: string): g is FollowUpGroup =>
  (FOLLOW_UP_GROUPS as readonly string[]).includes(g);

/**
 * The ready-written follow-up for a group. Only for app invites (the button of the first email goes
 * to sign-up); null for any other email, whose follow-up starts as a copy of it.
 */
export function followUpEmail(group: string, firstCtaUrl: string): FollowUpEmail | null {
  if (!isFollowUpGroup(group) || !/\/signup(\?|$)/.test(firstCtaUrl.trim())) return null;
  return { ...WORDS[group], ctaUrl: firstCtaUrl.trim() };
}
