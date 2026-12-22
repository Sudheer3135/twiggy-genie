"use client";
import { type SubmitEvent, useEffect, useRef } from "react";
import type { Bill } from "@/src/agent/events.ts";
import { button } from "./api.ts";
import type { Message, useChat } from "./useChat.ts";

const EXAMPLES = ["Something spicy under ₹300 in 30 minutes", "Suggest a dessert under ₹200", "Order a masala dosa"];
const TOOL_LABELS: Record<string, string> = {
  view_cart: "Checked your cart", search_restaurants: "Searched dishes", get_menu: "Read a menu", add_to_cart: "Changed the cart",
  preview_order: "Prepared the bill", place_order: "Sent your approval", track_order: "Checked your order", cancel_order: "Asked to cancel",
};

function Tools({ message }: { message: Message }) {
  if (message.tools.length === 0) return null;
  return (
    <ul aria-label="What Genie did" className="mb-2 space-y-1 text-sm text-stone-600">
      {message.tools.map((tool) => (
        <li key={tool.id}>
          {TOOL_LABELS[tool.name] ?? tool.name}
          {tool.status === "running" ? "…" : ` (${tool.ms} ms): ${tool.status === "ok" ? "" : "refused. "}${tool.summary}`}
        </li>
      ))}
    </ul>
  );
}

function BillCard({ bill }: { bill: Bill }) {
  return (
    <section aria-label="Bill" className="mt-3 rounded-lg border border-stone-300 p-3">
      <h3 className="font-semibold">{bill.restaurant?.name}</h3>
      <ul>
        {bill.lines.map((line) => (
          <li key={line.dish_id} className="flex justify-between gap-4"><span>{line.quantity} × {line.name}</span><span>₹{line.line_total}</span></li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-stone-300 pt-2 font-semibold"><span>Total</span><span>₹{bill.total}</span></p>
      <p className="text-sm">About {bill.eta_minutes} minutes. No fees are added.</p>
      <p className="text-sm text-stone-600">{bill.safety_note}</p>
    </section>
  );
}

export function Chat({ messages, busy, canApprove, ask }: ReturnType<typeof useChat>) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages]); // follows the text as it streams

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void ask(String(new FormData(form).get("message")));
    form.reset();
  }

  return (
    <section aria-label="Chat with Genie" className="flex min-h-[70vh] flex-col">
      <div role="log" aria-busy={busy} className="flex-1 space-y-4 overflow-y-auto pb-4">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p>Tell me what you feel like eating, your budget and how fast you need it.</p>
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="mr-2 rounded-full border border-stone-400 px-3 py-1" onClick={() => void ask(example)}>{example}</button>
            ))}
          </div>
        )}
        {messages.map((message, index) => (
          <article key={message.id} aria-label={message.from === "user" ? "You" : "Genie"}
            className={message.from === "user" ? "ml-auto w-fit max-w-[85%] rounded-xl bg-amber-100 px-4 py-2" : "max-w-[95%] rounded-xl bg-white px-4 py-3"}>
            <Tools message={message} />
            <p className="whitespace-pre-wrap">{message.text || (busy && index === messages.length - 1 && message.from === "genie" ? "Thinking…" : "")}</p>
            {message.suggestions.length > 0 && (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {message.suggestions.map(({ dish, why }) => (
                  <li key={dish.id} className="rounded-lg border border-stone-300 p-3">
                    <h3 className="font-semibold">{dish.name}, ₹{dish.price}</h3>
                    <p className="text-sm">{dish.restaurant}</p>
                    <p className="mt-2 text-sm font-medium">Why this fits</p>
                    <ul className="text-sm">{why.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                    <button type="button" className="mt-2 underline disabled:opacity-60" disabled={busy}
                      onClick={() => void ask(`Add ${dish.name} from ${dish.restaurant}`)}>Add to cart</button>
                  </li>
                ))}
              </ul>
            )}
            {message.bill && <BillCard bill={message.bill} />}
            {(message.bill || message.second) && (
              <button type="button" className={`${button} mt-3`} disabled={!canApprove || index !== messages.length - 1}
                onClick={() => void ask("Yes, place the order")}>
                {message.second ? `Yes, place this ₹${message.second.total} order` : "Approve and place order"}
              </button>
            )}
            {message.order && <p className="mt-2 text-sm">Order id: {message.order.order_id}</p>}
            {message.error && <p role="alert" className="mt-2 text-red-800">{message.error}</p>}
          </article>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-stone-300 pt-3">
        <input name="message" aria-label="Message to Genie" maxLength={500} required autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-stone-400 bg-white px-3 py-2" placeholder="What would you like to eat?" />
        <button type="submit" className={button} disabled={busy}>Send</button>
      </form>
      <p className="mt-2 text-sm text-stone-600">Genie uses Google Gemini, and Google may use messages to improve its products. Please do not share personal details here.</p>
    </section>
  );
}
