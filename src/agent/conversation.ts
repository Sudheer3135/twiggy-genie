// Saves chats. One message at a time per chat, without keeping a database transaction open while the model thinks.
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "../db/client.ts";
import { conversations } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type ConversationState, newState } from "./state.ts";

const busy = sql`now() + interval '60 seconds'`; // frees itself if the server dies; longer than any turn

export async function openConversation(userId: string, id?: string): Promise<{ id: string; state: ConversationState }> {
  const db = await getDb();
  if (!id) {
    const [row] = await db.insert(conversations).values({ userId, state: newState(), busyUntil: busy }).returning();
    return { id: row!.id, state: row!.state };
  }
  const mine = and(eq(conversations.id, id), eq(conversations.userId, userId));
  const [row] = await db.update(conversations).set({ busyUntil: busy })
    .where(and(mine, or(isNull(conversations.busyUntil), lt(conversations.busyUntil, sql`now()`)))).returning();
  if (row) return { id: row.id, state: row.state };
  const [exists] = await db.select({ id: conversations.id }).from(conversations).where(mine);
  throw exists
    ? new AppError("CHAT_BUSY", "Genie is still answering your last message.")
    : new AppError("NOT_FOUND", "Chat not found.");
}

export async function closeConversation(id: string, state: ConversationState): Promise<void> {
  await (await getDb()).update(conversations).set({ state, busyUntil: null, updatedAt: new Date() }).where(eq(conversations.id, id));
}
