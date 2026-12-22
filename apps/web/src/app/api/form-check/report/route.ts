import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { FORM_EXERCISES, extractJson } from "@ck/core";
import { formCheckAccess } from "@/lib/form-check";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Only numbers come in (no video, no photo): the measurements the phone worked out. */
const Input = z.object({
  exercise: z.enum(["squat", "bridge", "lunge", "split", "hinge"]),
  firstName: z.string().max(40).optional(),
  side: z.enum(["left", "right", "both"]),
  average: z.number().min(0).max(100),
  reps: z
    .array(
      z.object({
        n: z.number(),
        score: z.number(),
        checks: z
          .array(
            z.object({
              label: z.string().max(40),
              level: z.enum(["good", "borderline", "fix", "note"]),
              value: z.string().max(80),
              aim: z.string().max(80),
            }),
          )
          .max(8),
      }),
    )
    .min(1)
    .max(15),
  fatigue: z.object({ depthDrop: z.number(), upSlower: z.number() }).nullable(),
  match: z
    .object({
      percent: z.number(),
      focus: z.string().max(140),
      items: z
        .array(
          z.object({
            label: z.string().max(40),
            hers: z.string().max(20),
            coach: z.string().max(20),
            diff: z.string().max(80),
            close: z.boolean(),
          }),
        )
        .max(8),
    })
    .nullable(),
});

const Report = z.object({
  headline: z.string(),
  verdict: z.string(),
  wins: z.array(z.string()),
  next_session: z.array(z.object({ title: z.string(), how: z.string() })),
  coach_line: z.string(),
});
export type FormReport = z.infer<typeof Report>;

const SYSTEM = `You are Coach Chanveer's assistant at Chardikala Fitness, a women's strength studio in Surrey, BC. Most members are South Asian (often Punjabi) women, many busy mums and some postpartum. You write a short technique report for one set of one exercise, from measurements a phone camera took from the side.

Rules:
- Use only the numbers given. Never invent a measurement. Angles from one camera are estimates: speak in plain words ("about", "a little"), and round.
- Each check says what was measured, how it did and what to aim for. Angles are degrees from upright unless the text says otherwise.
- If a comparison with the coach is given, say how close her movement is to Coach Chanveer's own reps, and build the first next_session item on "focus" (the biggest difference). Different is not always wrong: body proportions change how a good rep looks, so suggest, do not scold.
- Say nothing about her back being rounded or her knees caving in: one side camera cannot see either.
- Warm, encouraging, like a real coach who believes in her. Lead with what went well. Never comment on her body, weight or looks.
- "next_session": at most 3 items, the most useful first, each a short title and one sentence on how. If her form is already good, give progressions instead of fixes.
- "coach_line": one short closing line in Chanveer's voice; you may mix in a little Punjabi (Roman script), for example "Shabash!".
- No medical claims, no diagnosis. If anything in the numbers looks like it could hurt (heels lifting a lot, very fast lowering), say to slow down and ask the coach, gently. Never mention the pelvic floor or diastasis; a camera cannot see them.
- Keep every string short: headline under 10 words, verdict 2-3 sentences, each win one sentence.`;

export async function POST(request: NextRequest) {
  const access = await formCheckAccess();
  if (!access.allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!process.env.ANTHROPIC_API_KEY)
    return NextResponse.json({ error: "The AI report is not set up." }, { status: 503 });
  const parsed = Input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Those measurements look wrong." },
      { status: 400 },
    );

  try {
    const client = new Anthropic({ maxRetries: 1, timeout: 55_000 });
    const res = await client.beta.messages.create({
      model: process.env.ANTHROPIC_FORM_MODEL || "claude-opus-5-5",
      max_tokens: 16_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Exercise: ${FORM_EXERCISES[parsed.data.exercise].name}\nMeasurements (JSON):\n${JSON.stringify(parsed.data)}`,
        },
      ],
      output_config: { effort: "medium", format: betaZodOutputFormat(Report) },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens")
      return NextResponse.json(
        { error: "The report could not be written." },
        { status: 502 },
      );
    const from = res.content.map((b) => b.type).lastIndexOf("fallback") + 1;
    const text = res.content
      .slice(from)
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
    const report = Report.safeParse(extractJson(text));
    if (!report.success)
      return NextResponse.json(
        { error: "The report could not be read." },
        { status: 502 },
      );
    console.log(
      "form check report",
      res.model,
      res.usage.input_tokens,
      res.usage.output_tokens,
    );
    return NextResponse.json({ report: report.data });
  } catch (e) {
    console.error(
      "form check report error",
      e instanceof Anthropic.APIError ? `${e.status}: ${e.message}` : (e as Error).name,
    );
    return NextResponse.json(
      { error: "The report could not be written." },
      { status: 502 },
    );
  }
}
