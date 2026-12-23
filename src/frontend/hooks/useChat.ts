"use client";
import { useEffect, useRef, useState } from "react";
import type { Bill, ChatEvent, Suggestion } from "@/src/shared/events.ts";
import { readEvents } from "@/src/shared/readEvents.ts";
import type { CartView } from "@/src/shared/cart.ts";
import { messageOf } from "../api.ts";

export type Tool = Extract<ChatEvent, { type: "tool" }>;
type Second = Extract<ChatEvent, { type: "second_confirmation" }>;
export type Message = {
  id: number; from: "user" | "genie"; text: string; tools: Tool[]; suggestions: Suggestion[];
  bill?: Bill; second?: Second; order?: Extract<ChatEvent, { type: "order" }>; error?: string; ms?: number;
};

function withEvent(message: Message, event: ChatEvent): Message {
  switch (event.type) {
    case "text": return { ...message, text: message.text + event.text };
    case "tool": return { ...message, tools: [...message.tools.filter((tool) => tool.id !== event.id), event] };
    case "suggestions": return { ...message, suggestions: event.items };
    case "bill": return { ...message, bill: event.bill };
    case "second_confirmation": return { ...message, second: event };
    case "order": return { ...message, order: event };
    case "error": return { ...message, error: event.message };
    case "done": return { ...message, ms: event.ms };
    default: return message;
  }
}

// Kept for this browser tab only, so a refresh does not lose the chat. Cleared when the person or profile changes.
const STORE = "twiggy-chat";
type Saved = { conversation?: string; messages: Message[] };
export const forgetChat = () => sessionStorage.removeItem(STORE);
function restore(): Saved {
  try {
    const saved: Saved = JSON.parse(sessionStorage.getItem(STORE) ?? "null") ?? { messages: [] };
    const cutOff = "This reply was interrupted. Please check your cart and orders before you try again.";
    return { ...saved, messages: saved.messages.map((message) =>
      message.from === "genie" && message.ms === undefined && !message.error ? { ...message, error: cutOff } : message) };
  } catch {
    return { messages: [] };
  }
}

export function useChat(cart: CartView | null, setCart: (cart: CartView) => void) {
  const [saved] = useState(restore);
  const [messages, setMessages] = useState<Message[]>(saved.messages);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // state updates are late, so this stops a double click
  const conversation = useRef(saved.conversation);
  useEffect(() => {
    if (messages.length) sessionStorage.setItem(STORE, JSON.stringify({ conversation: conversation.current, messages }));
  }, [messages]);

  // The bill waiting for a yes. Only the newest message counts, and any cart change switches it off.
  const last = messages.at(-1);
  const billed = last?.second ? messages.findLast((message) => message.bill)?.bill : last?.bill;
  const waiting = !busy && billed && billed.revision === cart?.revision ? {
    confirmation_id: billed.confirmation_id,
    ...(last?.second && { second_confirmation_id: last.second.second_confirmation_id }),
  } : undefined;

  async function ask(text: string) {
    if (sending.current || !text.trim()) return;
    sending.current = true;
    setBusy(true);
    const id = Date.now();
    const empty = { tools: [], suggestions: [] };
    setMessages((all) => [...all, { id, from: "user", text, ...empty }, { id: id + 1, from: "genie", text: "", ...empty }]);
    const apply = (event: ChatEvent) =>
      setMessages((all) => all.map((message) => message.id === id + 1 ? withEvent(message, event) : message));
    let finished = false;
    try {
      const reply = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, conversation_id: conversation.current, approval: waiting }),
      });
      if (!reply.ok || !reply.body) {
        if (reply.status === 404) conversation.current = undefined; // the old chat is gone, so the next message starts a new one
        throw new Error((await reply.json().catch(() => null))?.error?.message);
      }
      for await (const event of readEvents(reply.body)) {
        if (event.type === "start") conversation.current = event.conversation_id;
        if (event.type === "cart") setCart(event.cart);
        if (event.type === "done" || event.type === "error") finished = true;
        apply(event);
      }
      if (!finished) throw new Error("The connection dropped. Please check your cart and orders before you try again.");
    } catch (error) {
      apply({ type: "error", code: "CONNECTION", message: error instanceof TypeError ? "Could not reach Genie. Check your connection and try again." : messageOf(error) });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return { messages, busy, canApprove: waiting !== undefined, ask };
}
