// The only file that knows about Gemini. Everything else sees plain messages, tool calls and text.
import { setTimeout as sleep } from "node:timers/promises";
import { GoogleGenAI } from "@google/genai";
import { AppError } from "../errors.ts";
import { eventsUntilAbort, orAbort } from "./deadline.ts";
import { createPause } from "./pause.ts";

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

const BACKUP_AFTER_MS = 2_500; // a healthy call starts in about 1 second
const CALL_MS = 20_000;
const MAX_OUTPUT_TOKENS = 900;

// biome-ignore lint/suspicious/noExplicitAny: the SDK does not export its stream event types
type StreamEvent = any;

export async function ask(model: string, request: ModelRequest, onStart: () => void): Promise<ModelReply> {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(CALL_MS)]);
  const steps: Step[] = [];
  const argumentText: string[] = [];
  let text = "";
  let usage: StreamEvent = {};
  let finished = false;
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!, httpOptions: { retryOptions: { attempts: 1 } } });
  const stream = await orAbort(signal, ai.interactions.create({
    model, stream: true, store: false, // store:false = Google does not keep the conversation for later calls
    system_instruction: request.system, input: request.steps as never, tools: request.tools,
    generation_config: { thinking_level: "minimal", max_output_tokens: MAX_OUTPUT_TOKENS },
  }, { signal }));
  for await (const event of eventsUntilAbort(signal, stream as AsyncIterable<StreamEvent>)) {
    if (event.event_type === "error") throw Object.assign(new Error("model error"), { code: event.error?.code });
    if (event.event_type === "step.start") {
      onStart();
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

type Attempt<T> = (signal: AbortSignal, onStart: () => void) => Promise<T>;

// Runs the first attempt. If it is silent for too long, or fails, the next one starts as well.
// Whoever starts answering first wins and the others are stopped, so the user never sees two answers.
export function firstToStart<T>(attempts: Attempt<T>[], waitMs: number): Promise<T> {
  const stops = attempts.map(() => new AbortController());
  let winner = -1;
  const run = async (index: number): Promise<T> => {
    if (winner !== -1 || stops[index]!.signal.aborted) throw new Error("not needed");
    return attempts[index]!(stops[index]!.signal, () => {
      if (winner === -1) winner = index;
      stops.forEach((stop, other) => { if (other !== winner) stop.abort(); });
      stops[index]!.signal.throwIfAborted();
    });
  };
  const runs: Promise<T>[] = [];
  for (const index of attempts.keys()) {
    const before = runs[index - 1];
    runs.push(before ? Promise.race([before.then(() => {}, () => {}), sleep(waitMs * index, undefined, { ref: false })]).then(() => run(index)) : run(index));
  }
  return Promise.any(runs);
}

const pause = createPause(2, 60_000);
const busy = () => new AppError("MODEL_BUSY", "Genie's AI is busy or out of free quota right now. "
  + "Your cart is safe, and you can still browse, edit the cart, approve a bill and track orders.");

export const gemini: Model = async (request) => {
  const models = [process.env.GEMINI_MODEL, process.env.GEMINI_BACKUP_MODEL].filter((name): name is string => !!name);
  if (models.length === 0 || !process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY or GEMINI_MODEL is not set");
  if (pause.active()) throw busy();
  try {
    const reply = await firstToStart(models.map((model) => async (stop, onStart) => {
      try {
        return await ask(model, { ...request, signal: AbortSignal.any([request.signal, stop]) }, onStart);
      } catch (error) {
        const { status, code } = error as { status?: number; code?: string };
        if (!stop.aborted) console.error("model call failed:", model, status ?? code ?? (error instanceof Error ? error.name : "unknown")); // never the prompt
        throw error;
      }
    }), BACKUP_AFTER_MS);
    pause.worked();
    return reply;
  } catch {
    if (!request.signal.aborted) pause.failed(); // a visitor who left is not a failure
    throw busy();
  }
};
