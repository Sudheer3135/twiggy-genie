"use client";
import { type KeyboardEvent, type ReactNode, type SubmitEvent, useEffect, useRef, useState } from "react";
import type { CartView } from "@/src/commerce/types.ts";
import { rupees } from "./api.ts";
import { BillCard } from "./BillCard.tsx";
import { countItems } from "./Cart.tsx";
import { Dishes } from "./Dishes.tsx";
import { SendIcon } from "./icons.tsx";
import { OrderCard } from "./OrderCard.tsx";
import { Steps } from "./Steps.tsx";
import type { Message, useChat } from "./useChat.ts";

const SLOW_AFTER_MS = 6_000;
type Props = ReturnType<typeof useChat> & { cart: CartView | null; setCart: (cart: CartView) => void; openCart: () => void; welcome: ReactNode };

export function Chat({ messages, busy, canApprove, ask, cart, setCart, openCart, welcome }: Props) {
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [busy]);
  // Stay at the bottom while content grows (text, bill, tracking), unless the person scrolled up to read.
  useEffect(() => {
    const box = log.current;
    if (!box?.firstElementChild) return;
    const observer = new ResizeObserver(() => { if (following.current && box.querySelector("article")) box.scrollTop = box.scrollHeight; });
    observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return; // keep what was typed
    following.current = true;
    void ask(String(new FormData(event.currentTarget).get("message")));
    event.currentTarget.reset();
  }
  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  const reply = (message: Message, index: number) => {
    const latest = index === messages.length - 1;
    const working = busy && latest;
    return (
      <article key={message.id} aria-label="Genie" className="max-w-[40rem] animate-arrive space-y-3">
        {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
        {(!working || !message.text) && <Steps tools={message.tools} working={working} slow={slow} />}
        {message.suggestions.length > 0 && <Dishes items={message.suggestions} cart={cart} setCart={setCart} locked={busy} />}
        {(message.bill || message.second) && <BillCard message={message} live={canApprove && latest} busy={working} ask={ask} />}
        {message.order && <OrderCard id={message.order.order_id} total={message.order.total} refreshKey={busy ? 0 : messages.length - 1 - index} />}
        {message.error && <p role="alert" className="font-semibold text-bad">{message.error}</p>}
      </article>
    );
  };
  const items = countItems(cart);
  return (
    <section aria-label="Chat with Genie" className="flex min-h-0 flex-1 flex-col">
      <div ref={log} onScroll={({ currentTarget: box }) => { following.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80; }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 lg:px-6">
        <div role="log" aria-busy={busy} aria-label="Messages" className="space-y-6 py-5">
          {messages.length === 0 ? welcome : messages.map((message, index) => message.from === "genie" ? reply(message, index)
            : <article key={message.id} aria-label="You" className="ml-auto w-fit max-w-[85%] animate-arrive rounded-2xl rounded-br-md bg-wash px-4 py-2">{message.text}</article>)}
        </div>
      </div>
      <div className="border-t border-line bg-ivory px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6">
        {items > 0 && (
          <button type="button" className="btn mb-3 w-full justify-between bg-ink text-paper lg:hidden" onClick={openCart}>
            <span>{items} {items === 1 ? "item" : "items"}, {rupees(cart!.total)}</span><span>View cart</span>
          </button>
        )}
        <form onSubmit={submit} className="flex items-end gap-2">
          <textarea name="message" aria-label="Message to Genie" rows={1} maxLength={500} required autoComplete="off" enterKeyHint="send" onKeyDown={sendOnEnter}
            className="field field-sizing-content max-h-32 min-h-12 resize-none py-2.5" placeholder="Something spicy under ₹300" />
          <button type="submit" className="btn btn-main size-12 shrink-0 px-0" disabled={busy} aria-label="Send"><SendIcon /></button>
        </form>
        <p className="mt-2 text-xs text-soft">Genie uses Google Gemini, and Google may use messages to improve its products. Please do not share personal details here.</p>
      </div>
    </section>
  );
}
