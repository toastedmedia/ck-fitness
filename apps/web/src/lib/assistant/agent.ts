import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { coachCostUsd, correctionsBlock, guidesBlock, notesBlock } from "@ck/core";
import { guidesFor } from "@/lib/knowledge";
import { PRICES } from "@/lib/nutrition-ai";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { ASSISTANT_GUIDE } from "./guide.generated";
import { loadNotes } from "./notes";
import { loadCorrections } from "./learning";
import { ASSISTANT_RULES, STAFF_RULES } from "./prompt";
import {
  ASSISTANT_TOOLS,
  STAFF_TOOLS,
  TOOL_STATUS,
  runAssistantTool,
  type AssistantCard,
} from "./tools";

/** Settings, not constants: change them in Vercel without a code change. */
export const assistantModel = () =>
  process.env.ANTHROPIC_ASSISTANT_MODEL || "claude-sonnet-5-5";
const EFFORTS = ["low", "medium", "high"] as const;
type Effort = (typeof EFFORTS)[number];
const assistantEffort = (): Effort => {
  const e = process.env.ANTHROPIC_ASSISTANT_EFFORT as Effort;
  return EFFORTS.includes(e) ? e : "medium";
};
export const assistantConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const MAX_TURNS = 8;

export type AssistantEvent =
  | { t: "status"; text: string }
  | { t: "delta"; text: string }
  | { t: "card"; card: AssistantCard }
  | { t: "final"; text: string; cost_usd: number | null }
  | { t: "error"; text: string };

export async function* runAssistant(input: {
  db: ReturnType<typeof createAdminSupabase>;
  actor: string;
  actorName: string;
  roles: string[];
  /** Owners and admins: every tool. Other staff: how-to answers from their guides only. */
  full: boolean;
  history: { role: "user" | "assistant"; content: string }[];
  question: string;
}): AsyncGenerator<AssistantEvent> {
  if (!assistantConfigured()) {
    yield {
      t: "error",
      text: "The assistant needs ANTHROPIC_API_KEY in Vercel.",
    };
    return;
  }
  const now = new Date().toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    dateStyle: "full",
    timeStyle: "short",
  });
  const guides = guidesBlock(await guidesFor(input.roles));
  const [notes, corrections] = await Promise.all([
    // Owner notes can hold things meant for owners only, so other staff do not get them.
    input.full ? loadNotes(input.db).catch(() => []) : [],
    loadCorrections(input.db).catch(() => []),
  ]);
  const extra = [
    input.full ? notesBlock(notes) : "",
    input.full ? correctionsBlock(corrections) : "",
    `Now: ${now} (Vancouver). You are talking to ${input.actorName}.`,
  ].filter(Boolean);
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: input.full ? ASSISTANT_RULES : STAFF_RULES },
    {
      type: "text",
      text: input.full ? `${ASSISTANT_GUIDE}\n\n${guides}` : guides,
      cache_control: { type: "ephemeral" },
    },
    { type: "text", text: extra.join("\n\n") },
  ];
  const messages: Anthropic.MessageParam[] = [
    ...input.history.map((m) => ({ role: m.role, content: m.content })),
    {
      role: "user",
      content: [
        { type: "text", text: input.question, cache_control: { type: "ephemeral" } },
      ],
    },
  ];
  const model = assistantModel();
  const usage = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };
  let answer = "";
  const client = new Anthropic({ maxRetries: 2, timeout: 90_000 });
  const ctx = { db: input.db, actor: input.actor };

  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const stream = client.messages.stream({
        model,
        max_tokens: 8000,
        system,
        tools: input.full ? ASSISTANT_TOOLS : STAFF_TOOLS,
        messages,
        output_config: { effort: assistantEffort() },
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
        const note = "I can't help with that one.";
        yield { t: "delta", text: (answer ? "\n\n" : "") + note };
        answer += (answer ? "\n\n" : "") + note;
        break;
      }
      const calls = msg.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );
      if (msg.stop_reason !== "tool_use" || !calls.length) break;
      messages.push({ role: "assistant", content: msg.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const call of calls) {
        yield { t: "status", text: TOOL_STATUS[call.name] ?? "Working" };
        // Checked here too: staff can never reach an owner tool, whatever the model asks for.
        const r =
          input.full || STAFF_TOOLS.some((t) => t.name === call.name)
            ? await runAssistantTool(call.name, call.input, ctx)
            : { text: "Not available to this person.", isError: true };
        if (r.card) yield { t: "card", card: r.card };
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: r.text,
          is_error: r.isError,
        });
      }
      messages.push({ role: "user", content: results });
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
    console.error("admin assistant error", detail);
    if (!answer.trim()) {
      yield {
        t: "error",
        text: /credit|billing|balance/i.test(detail)
          ? "The Claude API has no credit left. Add a card in the Claude Console, then try again."
          : "The assistant could not answer just now. Please try again in a minute.",
      };
      return;
    }
  }
  const cost = coachCostUsd(PRICES[model], usage);
  console.log(
    "admin assistant",
    model,
    usage.input_tokens,
    usage.cache_read_input_tokens,
    usage.output_tokens,
  );
  yield { t: "final", text: answer.trim(), cost_usd: cost };
}
