/**
 * How the app works, for members. One source for the in-app Help page and for Ask Coach's
 * "how do I..." answers. Keep it in step with the screens (and docs/CK-BLUEPRINT.md, Part 1).
 */
export interface HelpTopic {
  slug: string;
  title: string;
  /** One line: what this helps with. */
  summary: string;
  steps: string[];
  /** The page that does it (in-app path). */
  href?: string;
  hrefLabel?: string;
  /** Extra tips shown under the steps. */
  tips?: string[];
  /** Words people use when they ask about it (for search). */
  keywords?: string[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    slug: "get-started",
    title: "Get started",
    summary: "Download the app, create your account and set up your plan.",
    steps: [
      "iPhone: download Chardikala Fitness from the App Store. Android or computer: go to app.chardikalafitness.com.",
      "Tap Get Started Free and sign up with your name, email, phone and a password.",
      "Open the email we send you and tap the button to confirm your email.",
      "Answer the 5 short questions about your goal, level, days and food.",
      "Add your starting photos (highly recommended, you can skip) and you land on Home.",
    ],
    tips: [
      "No email? Check your spam folder, then use Forgot password on the login screen.",
    ],
    keywords: [
      "sign up",
      "register",
      "download",
      "install",
      "new",
      "account",
      "confirm email",
    ],
  },
  {
    slug: "home",
    title: "Your daily routine (Home)",
    summary: "What to do each day and how your CK Score works.",
    steps: [
      "Home shows today's workout at the top: tap it to start.",
      "Your CK Score fills up as you do today's things: workout, water, steps, weigh-in and the daily check-in.",
      "Tap a tile to log it: add water (250 or 500 mL), add steps, log your weight, or do the 15-second check-in.",
      "Scroll down for This week, your weight and your BMI.",
    ],
    href: "/home",
    hrefLabel: "Open Home",
    keywords: ["score", "water", "steps", "daily", "check in", "today"],
  },
  {
    slug: "trainings",
    title: "Start a training",
    summary: "Find a training, play the videos and mark lessons done.",
    steps: [
      "Tap Trainings in the bottom bar.",
      "Open a training and tap the first lesson.",
      "Press play. When you finish, tap Mark complete (some lessons do this on their own at the end).",
      "Your next lesson shows on Home the next day.",
    ],
    tips: [
      "A lock means the training is for CK Members: tap Ask about member access to message the team.",
      "Videos buffering? They adjust to your connection; on weak Wi-Fi give them a few seconds.",
    ],
    href: "/programs",
    hrefLabel: "Open Trainings",
    keywords: ["workout", "video", "lesson", "program", "locked", "complete"],
  },
  {
    slug: "my-plan",
    title: "Change your training days and reminder",
    summary: "Pick the days you train, how many workouts a week and your reminder time.",
    steps: [
      "Tap My Week in the bottom bar (the tick icon).",
      "In My plan, tap the days you want to train.",
      "Use − and + to set how many workouts a week.",
      "Set your workout reminder time and tap Save my plan.",
    ],
    tips: ['CK Members can also ask Coach: "Move my workouts to Monday and Wednesday".'],
    href: "/accountability",
    hrefLabel: "Open My Week",
    keywords: ["days", "schedule", "plan", "reminder", "time", "commitment", "change"],
  },
  {
    slug: "missed-workout",
    title: "Missed a workout",
    summary: "Move it to another day, rest, or skip without losing your week.",
    steps: [
      "On Home or My Week, tap the day with ! in This week.",
      "Tap Move it, or open My Week.",
      "Choose Reschedule (moves it to your next free day), Rest or Skip.",
    ],
    tips: [
      "One missed day does not end the week. Restart small: a 20-minute workout counts.",
    ],
    href: "/accountability",
    hrefLabel: "Open My Week",
    keywords: ["missed", "skip", "reschedule", "behind", "move"],
  },
  {
    slug: "weekly-checkin",
    title: "Weekly check-in (Mondays)",
    summary: "A one-minute look back at your week that shapes the next one.",
    steps: [
      "On Monday you get a reminder, or tap Your weekly check-in in My Week.",
      "Rate your energy, sleep, soreness and confidence (1 to 5).",
      "Say what got in the way, if anything, and choose next week's workouts.",
      "Tap Save. Your answers show in Progress under How your weeks feel.",
    ],
    href: "/accountability/checkin",
    hrefLabel: "Do the check-in",
    keywords: ["weekly", "monday", "check in", "review"],
  },
  {
    slug: "weight",
    title: "Log your weight and measurements",
    summary: "Track weight, waist and more, and see your trend.",
    steps: [
      "Weight: on Home, tap Log Weight in Weight progress, type it and Save.",
      "Measurements: on Progress, tap Log measurements, fill in what you measured and Save.",
      "See your trend in Progress: switch 1M, 3M or All, and tap the chart to see each day.",
    ],
    tips: [
      "Weigh in once a week, same time of day, before eating. Daily ups and downs are normal.",
      "Measure once a month; inches often move before the scale does.",
      "You can switch kg/cm or lb/in in Profile -> Units.",
    ],
    href: "/progress",
    hrefLabel: "Open Progress",
    keywords: [
      "weight",
      "weigh in",
      "scale",
      "measurements",
      "waist",
      "kg",
      "lb",
      "units",
    ],
  },
  {
    slug: "bmi",
    title: "Understand your BMI",
    summary: "What your number means for your height, and what to do next.",
    steps: [
      "Your BMI card is on Home and Progress, worked out from your latest weight and your height.",
      "The colour shows your range; tap any colour on the scale to read what that range means.",
      "It shows the healthy weight range for your height and a realistic first goal (5% of your weight).",
      "Tap What should I do? for three next steps.",
    ],
    tips: [
      "BMI is a rough guide: it does not see muscle. Your waist, strength and energy matter too.",
    ],
    href: "/progress",
    hrefLabel: "See my BMI",
    keywords: ["bmi", "healthy weight", "obese", "overweight", "body mass"],
  },
  {
    slug: "photos",
    title: "Progress photos",
    summary: "Take private photos to see changes the scale can't show.",
    steps: [
      "Go to Progress and tap Progress photos.",
      "Take or choose a front, side and back photo.",
      "Retake them every 4 weeks in the same spot, same light, same clothes.",
    ],
    tips: ["Your photos are private: only you and your CK coaches can see them."],
    href: "/progress/photos",
    hrefLabel: "Open photos",
    keywords: ["photos", "pictures", "before after", "progress pictures"],
  },
  {
    slug: "notifications",
    title: "Turn on notifications",
    summary: "Get your workout reminders and coach messages on your phone.",
    steps: [
      "iPhone: when the app asks, tap Allow.",
      "Missed it? Open iPhone Settings -> Chardikala -> Notifications and turn on Allow Notifications.",
      "Choose which reminders you get in Profile -> Notifications.",
    ],
    tips: [
      "Android phone notifications are coming soon; you will still see everything in the bell at the top.",
    ],
    href: "/profile",
    hrefLabel: "Open Profile",
    keywords: ["notifications", "reminders", "push", "alerts", "not getting"],
  },
  {
    slug: "apple-health",
    title: "Connect Apple Health (iPhone)",
    summary: "Fill in your steps and weight automatically.",
    steps: [
      "Make sure your app is updated (version 1.0.2 or newer).",
      "Go to Profile -> Apple Health and tap Connect.",
      "On Apple's screen, allow Steps and Weight.",
      "Your steps update each time you open the app.",
    ],
    tips: ["Android does not have Apple Health; type your steps on Home instead."],
    href: "/profile",
    hrefLabel: "Open Profile",
    keywords: ["apple health", "health app", "steps", "watch", "sync"],
  },
  {
    slug: "ask-coach",
    title: "Ask Coach (CK Members)",
    summary: "Your AI coach for workouts, food, BMI and women's health.",
    steps: [
      "Tap Ask Coach at the bottom of any page: a chat window opens.",
      "Ask anything, or tap one of the suggested questions.",
      "Tap the camera to send progress photos (front and side, fitted clothes) for feedback. Photos are not saved.",
      "Tap 👍 or 👎 under an answer to help Coach get better.",
    ],
    tips: [
      "Coach can change your training days and reminders and send you check-ins, only after you say yes.",
      "See or stop what Coach remembers and its check-ins in the window's menu -> What Coach remembers.",
      "Coach is not a doctor: for pain, pregnancy or a health condition, check with your doctor.",
    ],
    keywords: ["coach", "ai", "chat", "assistant", "ask"],
  },
  {
    slug: "meal-plan",
    title: "Meal plan",
    summary: "See this week's vegetarian or non-vegetarian plan from your coach.",
    steps: [
      "On Home (For you) or Progress, tap Meal plan.",
      "Switch between Vegetarian and Non-vegetarian at the top.",
    ],
    href: "/accountability/diet",
    hrefLabel: "Open meal plan",
    keywords: ["meal plan", "diet", "food", "vegetarian", "recipes"],
  },
  {
    slug: "sign-in",
    title: "Sign in or reset your password",
    summary: "Can't get in? Reset it in a minute.",
    steps: [
      "On the login screen, tap Forgot password.",
      "Type your email and tap the button.",
      "Open the email and tap the link: it opens the app so you can choose a new password.",
    ],
    tips: ["On iPhone, let it save your password so you are not asked again."],
    keywords: ["password", "login", "sign in", "locked out", "forgot", "reset"],
  },
  {
    slug: "account",
    title: "Your data and account",
    summary: "Download your data or delete your account.",
    steps: [
      "Go to Profile -> Help and privacy.",
      "Tap Download my data for a copy of everything.",
      "To delete everything, tap Delete my account at the bottom of Profile and type DELETE.",
    ],
    href: "/profile",
    hrefLabel: "Open Profile",
    keywords: ["delete", "data", "privacy", "export", "remove account"],
  },
  {
    slug: "contact",
    title: "Talk to a real person",
    summary: "Message the CK team or WhatsApp us.",
    steps: [
      "Tap your initial at the top right -> Help and support, or open the link below.",
      "Choose a topic, write your message and send. We reply in the app.",
      "Or WhatsApp us from Profile -> Help and privacy.",
    ],
    href: "/accountability/help",
    hrefLabel: "Send a message",
    keywords: ["contact", "support", "help", "whatsapp", "person", "team"],
  },
];

/** Topics that match what she typed (title, summary, steps and keywords). */
export function searchHelp(
  query: string,
  topics: HelpTopic[] = HELP_TOPICS,
): HelpTopic[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (!words.length) return topics;
  return topics
    .map((t) => {
      const hay =
        `${t.title} ${t.summary} ${(t.keywords ?? []).join(" ")} ${t.steps.join(" ")}`.toLowerCase();
      const score = words.reduce(
        (a, w) => a + (hay.includes(w) ? (t.title.toLowerCase().includes(w) ? 3 : 1) : 0),
        0,
      );
      return { t, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.t);
}

/** The guide as plain text for Ask Coach's knowledge. */
export function helpGuideText(topics: HelpTopic[] = HELP_TOPICS): string {
  return topics
    .map(
      (t) =>
        `## ${t.title} (help link: /help#${t.slug}${t.href ? `; page: ${t.href}` : ""})\n${t.steps
          .map((s, i) => `${i + 1}. ${s}`)
          .join("\n")}${t.tips?.length ? `\nTips: ${t.tips.join(" ")}` : ""}`,
    )
    .join("\n\n");
}
