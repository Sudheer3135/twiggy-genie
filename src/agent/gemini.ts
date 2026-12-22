// The only file that knows about Gemini. Everything else sees plain messages, tool calls and text.
import { GoogleGenAI } from "@google/genai";
import { AppError } from "../errors.ts";

export type ToolSpec = { type: "function"; name: string; description: string; parameters: Record<string, unknown> };
export type ToolCall = { id: string; name: string; arguments: Record<string, unknown> };
type Text = { type: "text"; text: string };
export type Step =
  | { type: "user_input" | "model_output"; content: Text[] }
  | { type: "thought"; signature?: string }
  | ({ type: "function_call" } & ToolCall)
  | { type: "function_result"; name: string; call_id: string; result: Text[] };
export type ModelRequest = { system: string; steps: Step[]; tools: ToolSpec[]; signal: AbortSignal; onText: (text: string) => void };
export type ModelReply = { steps: Step[]; calls: ToolCall[]; text: string; model: string; inputTokens: number; outputTokens: number };
export type Model = (request: ModelRequest) => Promise<ModelReply>;

export const textStep = (type: "user_input" | "model_output", text: string): Step => ({ type, content: [{ type: "text", text }] });

const FIRST_EVENT_MS = { main: 6_000, backup: 12_000 }; // a healthy call starts in 1 to 4 seconds
const CALL_MS = 25_000;
const MAX_OUTPUT_TOKENS = 900;

// biome-ignore lint/suspicious/noExplicitAny: the SDK does not export its stream event types
type StreamEvent = any;

async function ask(model: string, patience: number, request: ModelRequest): Promise<ModelReply> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), patience);
  const signal = AbortSignal.any([request.signal, stop.signal, AbortSignal.timeout(CALL_MS)]);
  const steps: Step[] = [];
  const argumentText: string[] = [];
  let text = "";
  let usage: StreamEvent = {};
  let finished = false;
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!, httpOptions: { retryOptions: { attempts: 1 } } });
    const stream = await ai.interactions.create({
      model, stream: true, store: false, // store:false = Google does not keep the conversation for later calls
      system_instruction: request.system, input: request.steps as never, tools: request.tools,
      generation_config: { thinking_level: "minimal", max_output_tokens: MAX_OUTPUT_TOKENS },
    }, { signal });
    for await (const event of stream as AsyncIterable<StreamEvent>) {
      clearTimeout(timer);
      if (event.event_type === "error") throw Object.assign(new Error("model error"), { code: event.error?.code });
      if (event.event_type === "step.start") {
        steps[event.index] = structuredClone(event.step);
        if (event.step.type === "model_output") steps[event.index] = textStep("model_output", "");
      }
      if (event.event_type === "step.delta") {
        const step = steps[event.index];
        const { delta } = event;
        if (delta.type === "thought_signature" && step?.type === "thought") step.signature = (step.signature ?? "") + delta.signature;
        if (delta.type === "arguments_delta") argumentText[event.index] = (argumentText[event.index] ?? "") + delta.arguments;
        if (delta.type === "text" && step?.type === "model_output") {
          step.content[0]!.text += delta.text;
          text += delta.text;
          request.onText(delta.text);
        }
      }
      if (event.event_type === "interaction.completed") {
        finished = true;
        usage = event.interaction.usage ?? {};
      }
    }
    if (!finished) throw new Error("the model stream ended early");
  } finally {
    clearTimeout(timer);
  }
  steps.forEach((step, index) => {
    if (step.type === "function_call" && argumentText[index]) step.arguments = JSON.parse(argumentText[index]);
  });
  return {
    steps: steps.filter((step) => step.type !== "model_output" || step.content[0]!.text !== ""),
    calls: steps.filter((step) => step.type === "function_call"),
    text, model, inputTokens: usage.total_input_tokens ?? 0,
    outputTokens: (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0),
  };
}

// Tries the main model, then the backup one. Never after text was already shown, or the user would see it twice.
export const gemini: Model = async (request) => {
  const models = [process.env.GEMINI_MODEL, process.env.GEMINI_BACKUP_MODEL].filter((name): name is string => !!name);
  if (models.length === 0 || !process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY or GEMINI_MODEL is not set");
  let shown = false;
  for (const [index, model] of models.entries()) {
    const patience = index === models.length - 1 ? FIRST_EVENT_MS.backup : FIRST_EVENT_MS.main;
    try {
      return await ask(model, patience, { ...request, onText: (text) => { shown = true; request.onText(text); } });
    } catch (error) {
      const { status, code } = error as { status?: number; code?: string };
      console.error("model call failed:", model, status ?? code ?? (error instanceof Error ? error.name : "unknown")); // never the prompt
      if (request.signal.aborted || shown) break;
    }
  }
  throw new AppError("MODEL_BUSY", "Genie's AI is busy or out of free quota right now. "
    + "Your cart is safe, and you can still browse, edit the cart, approve a bill and track orders.");
};
