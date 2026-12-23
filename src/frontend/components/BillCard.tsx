import type { Bill } from "@/src/shared/events.ts";
import { rupees } from "../api.ts";
import type { Message } from "../hooks/useChat.ts";

export function BillLines({ bill }: { bill: Pick<Bill, "lines" | "total"> }) {
  return (
    <>
      <ul className="space-y-1">
        {bill.lines.map((line) => (
          <li key={line.dish_id} className="flex justify-between gap-4"><span>{line.quantity} × {line.name}</span><span className="tabular-nums">{rupees(line.line_total)}</span></li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between border-t border-dashed border-[#a8957a] pt-3 text-lg font-semibold"><span>Total</span><span className="tabular-nums">{rupees(bill.total)}</span></p>
    </>
  );
}

// Buttons work only on the newest bill, and only while the cart still matches it.
export function BillCard({ message, live, busy, ask }: { message: Message; live: boolean; busy: boolean; ask: (text: string) => Promise<void> }) {
  const { bill, second } = message;
  // "It" is clear only when the bill has one dish.
  const single = bill?.lines.length === 1 ? ["Swap it for something less spicy"] : [];
  const changes = [...(single.length && bill?.lines[0]?.quantity === 1 ? ["Make it two"] : []), ...single, "No"];
  const total = second?.total ?? bill?.total ?? 0;
  return (
    <section aria-label="Bill" className={`rounded-2xl border border-line p-4 ${live || busy ? "bg-paper" : ""}`}>
      {bill && (
        <>
          <h3 className="mb-2 font-semibold">{bill.restaurant?.name}</h3>
          <BillLines bill={bill} />
          <p className="mt-1 text-sm text-soft">Arrives in about {bill.eta_minutes} minutes. No fees are added. {bill.safety_note}</p>
        </>
      )}
      {second && <p className="font-semibold">Second yes needed for orders above ₹2,000</p>}
      {live ? (
        <>
          <button type="button" className="btn btn-main mt-4 w-full" onClick={() => void ask("Yes, place the order")}>
            {second ? `Yes, place this ${rupees(total)} order` : `Approve and place order, ${rupees(total)}`}
          </button>
          {!second && (
            <fieldset aria-label="Change this order" className="mt-3 flex flex-wrap gap-2">
              {changes.map((change) => <button key={change} type="button" className="btn btn-quiet px-3 text-sm" onClick={() => void ask(change)}>{change === "No" ? "Don't place it" : change}</button>)}
            </fieldset>
          )}
        </>
      ) : !busy && <p className="mt-3 text-sm font-semibold">This bill is closed.</p>}
    </section>
  );
}
