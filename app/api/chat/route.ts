import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { connectCommerce } from "@/src/backend/agent/commerce.ts";
import { closeConversation, openConversation } from "@/src/backend/agent/conversation.ts";
import type { ChatEvent } from "@/src/shared/events.ts";
import { gemini } from "@/src/backend/agent/gemini.ts";
import { runTurn } from "@/src/backend/agent/turn.ts";
import { requireUser } from "@/src/backend/auth/requireUser.ts";
import { digest, issueToken } from "@/src/backend/auth/tokens.ts";
import { getDb } from "@/src/backend/db/client.ts";
import { tokens } from "@/src/backend/db/schema.ts";
import { AppError } from "@/src/backend/errors.ts";
import { errorResponse, readJson } from "@/src/backend/http.ts";
import { limitChat } from "@/src/backend/rateLimit.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const TURN_MS = 45_000; // Amplify stops a request after 60 seconds; we stop earlier and say so

const body = z.object({
  message: z.string().trim().min(1).max(500),
  conversation_id: z.uuid().optional(),
  // The ids from the bill on screen. Needed, together with a clear yes, to place an order.
  approval: z.object({ confirmation_id: z.string().max(100), second_confirmation_id: z.string().max(100).optional() }).optional(),
});

export async function POST(request: Request): Promise<Response> {
  try {
    const user = await requireUser(request);
    const input = await readJson(request, body);
    await limitChat(request);
    const chat = await openConversation(user.id, input.conversation_id);

    // An API caller's own token is reused. A website user gets a token that lives only for this one message.
    const bearer = request.headers.get("authorization")?.replace(/^Bearer /i, "");
    const token = bearer ?? await issueToken(user.id, 2 / 60);
    const started = performance.now();
    const cancelled = new AbortController();
    const signal = AbortSignal.any([request.signal, cancelled.signal, AbortSignal.timeout(TURN_MS)]);
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (event: ChatEvent) => {
          if (!cancelled.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        };
        emit({ type: "start", conversation_id: chat.id });
        let connection: Awaited<ReturnType<typeof connectCommerce>> | undefined;
        try {
          connection = await connectCommerce(token, emit, signal);
          const usage = await runTurn({
            user, message: input.message, approval: input.approval, state: chat.state,
            commerce: connection.commerce, model: gemini, emit, signal,
          });
          emit({ type: "done", ms: Math.round(performance.now() - started), tool_calls: connection.commerce.count(), usage });
        } catch (error) {
          const known = error instanceof AppError;
          if (!known) console.error("chat failed:", error instanceof Error ? error.name : "unknown", (error as { code?: unknown }).code ?? "");
          emit({ type: "error", code: known ? error.code : signal.aborted ? "TIMEOUT" : "INTERNAL",
            message: known ? error.message : "That took too long or something went wrong. Please check your cart and try again." });
        } finally {
          await Promise.allSettled([
            closeConversation(chat.id, chat.state),
            connection?.close(),
            bearer ? undefined : getDb().then((db) => db.delete(tokens).where(and(eq(tokens.digest, digest(token)), eq(tokens.userId, user.id)))),
          ]);
          if (!cancelled.signal.aborted) controller.close();
        }
      },
      cancel: () => cancelled.abort(),
    });
    return new Response(stream, { headers: {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
    } });
  } catch (error) {
    return errorResponse(error);
  }
}
