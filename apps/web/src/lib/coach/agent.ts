import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { COACH_HISTORY, coachCostUsd, type Viewer } from "@ck/core";
import type { AppContext } from "@/lib/app";
import { PRICES } from "@/lib/nutrition-ai";
import { getCoachKnowledge } from "./knowledge";
import { loadMemberFacts } from "./member";
import { COACH_RULES } from "./prompt";
import { COACH_TOOLS, TOOL_STATUS, runCoachTool, type ToolContext } from "./tools";

export const COACH_EFFORTS = ["low", "medium", "high"] as const;
type Effort = (typeof COACH_EFFORTS)[number];
/** Settings, not constants: change them in Vercel without a code change. */
export const coachModel = () => process.env.ANTHROPIC_COACH_MODEL || "claude-sonnet-5-5";
export const coachEffort = (): Effort => {
  const e = process.env.ANTHROPIC_COACH_EFFORT as Effort;
  return COACH_EFFORTS.includes(e) ? e : "medium";
};
export const coachConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const MAX_TURNS = 6;

export type CoachEvent =
  | { t: "status"; text: string }
  | { t: "delta"; text: string }
  | { t: "final"; text: string; tools: string[]; usage: Usage; model: string }
  | { t: "error"; text: string };

interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  cost_usd: number | null;
}

/**
 * One answer from the coach, streamed. Runs the tool loop on the server (tools read and write
 * only this member's data), and yields text as it is written.
 */
export async function* runCoach(input: {
  userId: string;
  viewer: Viewer;
  tz: string;
  today: string;
  page: string | null;
  history: { role: "user" | "assistant"; content: string }[];
  question: string;
  /** Her signed-in context, for tools that change her own plan. */
  app: AppContext;
  /** Photos she attached to this question (JPEG, base64). Sent to the model, never stored. */
  images?: string[];
}): AsyncGenerator<CoachEvent> {
  if (!coachConfigured()) {
    yield { t: "error", text: "Ask Coach is not set up yet. Please try again later." };
    return;
  }
  const knowledge = await getCoachKnowledge();
  const member = await loadMemberFacts({
    userId: input.userId,
    viewer: input.viewer,
    tz: input.tz,
    today: input.today,
    data: knowledge.data,
    page: input.page,
  });
  const ctx: ToolContext = { knowledge, member, viewer: input.viewer, app: input.app };

  // Cached prefix: tools, rules and CK knowledge (the same for every member). Then her own details.
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: COACH_RULES },
    { type: "text", text: knowledge.prompt, cache_control: { type: "ephemeral" } },
    { type: "text", text: member.snapshot },
  ];
  const messages: Anthropic.MessageParam[] = [
    ...input.history
      .slice(-COACH_HISTORY)
      .map((m) => ({ role: m.role, content: m.content })),
    {
      role: "user",
      content: [
        ...(input.images ?? []).map((data): Anthropic.ImageBlockParam => ({
          type: "image",
          source: { type: "base64", media_type: "image/jpeg", data },
        })),
        {
          type: "text",
          text: input.images?.length
            ? `${input.question}\n\n(She attached ${input.images.length} photo${input.images.length > 1 ? "s" : ""}.)`
            : input.question,
          cache_control: { type: "ephemeral" },
        },
      ],
    },
  ];
  const tools: Anthropic.Tool[] = COACH_TOOLS.map((t) => ({
    ...t,
    eager_input_streaming: true,
  }));

  const model = coachModel();
  const usage: Usage = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
    cost_usd: null,
  };
  const used: string[] = [];
  let answer = "";
  const client = new Anthropic({ maxRetries: 2, timeout: 90_000 });

  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const stream = client.messages.stream({
        model,
        max_tokens: 8000,
        system,
        tools,
        messages,
        output_config: { effort: coachEffort() },
      });
      const queue: string[] = [];
      let wake: (() => void) | null = null;
      let finished = false;
      stream.on("text", (d) => {
        queue.push(d);
        wake?.();
      });
      const done = stream.finalMessage().finally(() => {
        finished = true;
        wake?.();
      });
      // Pass text on as it arrives.
      while (!finished || queue.length) {
        if (queue.length) {
          const d = queue.shift()!;
          answer += d;
          yield { t: "delta", text: d };
        } else await new Promise<void>((r) => (wake = r));
        wake = null;
      }
      const msg = await done;
      usage.input_tokens += msg.usage.input_tokens;
      usage.output_tokens += msg.usage.output_tokens;
      usage.cache_read_input_tokens += msg.usage.cache_read_input_tokens ?? 0;
      usage.cache_creation_input_tokens += msg.usage.cache_creation_input_tokens ?? 0;

      if (msg.stop_reason === "refusal") {
        const note =
          "I can't help with that one. If it's about your health, please talk to your doctor, or [message the CK team](/accountability/help).";
        answer += (answer ? "\n\n" : "") + note;
        yield { t: "delta", text: (answer === note ? "" : "\n\n") + note };
        break;
      }
      const calls = msg.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );
      if (msg.stop_reason !== "tool_use" || !calls.length) break;

      messages.push({ role: "assistant", content: msg.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const call of calls) {
        used.push(call.name);
        yield { t: "status", text: TOOL_STATUS[call.name] ?? "Thinking" };
        const r = await runCoachTool(call.name, call.input, ctx);
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: r.text,
          is_error: r.isError,
        });
      }
      messages.push({ role: "user", content: results });
      // Text from before a tool call and after it should read as separate paragraphs.
      if (answer && !answer.endsWith("\n")) {
        answer += "\n\n";
        yield { t: "delta", text: "\n\n" };
      }
    }
  } catch (e) {
    const detail =
      e instanceof Anthropic.APIError
        ? `${e.status ?? "network"}: ${e.message}`.slice(0, 300)
        : (e as Error).message;
    console.error("ask coach error", detail);
    if (!answer.trim()) {
      yield {
        t: "error",
        text: "Coach could not answer just now. Please try again in a minute.",
      };
      return;
    }
  }
  usage.cost_usd = coachCostUsd(PRICES[model], usage);
  console.log(
    "ask coach",
    model,
    usage.input_tokens,
    usage.cache_read_input_tokens,
    usage.output_tokens,
  );
  yield { t: "final", text: answer.trim(), tools: used, usage, model };
}
