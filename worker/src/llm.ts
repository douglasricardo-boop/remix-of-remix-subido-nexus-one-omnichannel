// Camada 2 do coach: LLM rápido (Claude Haiku ou GPT mini) com saída JSON por ferramenta.
// Sem chave de IA no worker, pede as dicas ao Nexus (provedor da conta ou gateway do workspace).
import {
  COACH_TIPS_SCHEMA,
  buildCoachPrompt,
  type CoachState,
} from "../../src/features/coach/engine.ts";
import type { PlaybookContent } from "../../src/features/playbooks/types.ts";
import { coachTips } from "./nexus.ts";

export interface LlmTip {
  kind: string;
  title: string;
  body: string;
}

export async function llmTips(
  room: string,
  pb: PlaybookContent,
  recent: { speaker: "vendedor" | "cliente"; text: string }[],
  state: CoachState,
): Promise<LlmTip[]> {
  const { system, user } = buildCoachPrompt(pb, recent, state);
  const anthropic = process.env["ANTHROPIC_API_KEY"];
  const openai = process.env["OPENAI_API_KEY"];
  if (anthropic) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": anthropic,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: process.env["COACH_MODEL"] ?? "claude-haiku-5-5",
        max_tokens: 400,
        system,
        messages: [{ role: "user", content: user }],
        tools: [
          { name: "dicas", description: "Dicas para o vendedor", input_schema: COACH_TIPS_SCHEMA },
        ],
        tool_choice: { type: "tool", name: "dicas" },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`anthropic ${res.status}`);
    const j = (await res.json()) as { content?: { type: string; input?: { tips?: LlmTip[] } }[] };
    return j.content?.find((c) => c.type === "tool_use")?.input?.tips ?? [];
  }
  if (openai) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${openai}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env["COACH_MODEL"] ?? "gpt-5.4-mini",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        tools: [{ type: "function", function: { name: "dicas", parameters: COACH_TIPS_SCHEMA } }],
        tool_choice: { type: "function", function: { name: "dicas" } },
        max_completion_tokens: 400,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`openai ${res.status}`);
    const j = (await res.json()) as {
      choices?: { message?: { tool_calls?: { function?: { arguments?: string } }[] } }[];
    };
    const args = j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    return args ? ((JSON.parse(args) as { tips?: LlmTip[] }).tips ?? []) : [];
  }
  return (await coachTips(room, recent, state.covered)).tips;
}
