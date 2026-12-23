"use client";
import { useEffect, useState } from "react";
import { cancelOrder, messageOf, rupees, type TrackedOrder } from "../api.ts";
import { CheckIcon } from "./icons.tsx";

const STAGES = [
  ["PLACED", "Order placed"], ["ACCEPTED", "Restaurant accepted"], ["PREPARING", "Food is being prepared"],
  ["OUT_FOR_DELIVERY", "Out for delivery"], ["DELIVERED", "Delivered"],
] as const;
const clock = (time: string) => new Date(time).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

const RETRIES_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

// EventSource reconnects by itself when the server says so, and sends the last status it saw.
// After an error page (for example 503) it gives up for good, so then we start a new one, a few times.
function useTracking(id: string) {
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    let events: EventSource;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const connect = () => {
      events = new EventSource(`/api/orders/${id}/events`);
      events.onmessage = ({ data }) => {
        failures = 0;
        const next: TrackedOrder = JSON.parse(data);
        setOrder(next);
        if (next.status === "DELIVERED" || next.status === "CANCELLED") events.close();
      };
      events.onerror = () => {
        const wait = RETRIES_MS[failures];
        if (events.readyState !== EventSource.CLOSED || wait === undefined) return;
        failures++;
        timer = setTimeout(connect, wait);
      };
    };
    connect();
    return () => { clearTimeout(timer); events.close(); };
  }, [id, visit]);
  return { order, refresh: () => setVisit((number) => number + 1) };
}

export function OrderCard({ id, total, refreshKey }: { id: string; total: number; refreshKey: number }) {
  const { order, refresh } = useTracking(id);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => { if (refreshKey > 0) refresh(); }, [refreshKey]);

  async function cancel() {
    setProblem("");
    try {
      await cancelOrder(id);
    } catch (error) {
      setProblem(messageOf(error));
    }
    setAsking(false);
    refresh();
  }
  const times = new Map<string, string>(order?.timeline.map((step) => [step.status, step.at]));
  const cancelled = order?.status === "CANCELLED";
  return (
    <section aria-label="Order tracking" className="rounded-2xl border border-line bg-paper p-4">
      <div className="flex justify-between gap-4">
        <h3 className="font-semibold">{order ? order.restaurant.name : "Your order"}</h3>
        <p className="font-semibold tabular-nums">{rupees(total)}</p>
      </div>
      {order && <p className="text-sm text-soft">{order.lines.map((line) => `${line.quantity} × ${line.name}`).join(", ")}</p>}
      <p className="sr-only" role="status">{order ? `Order status: ${order.status.toLowerCase().replaceAll("_", " ")}` : ""}</p>
      <ol className="mt-3">
        {(cancelled ? STAGES.filter(([status]) => times.has(status)) : STAGES).map(([status, label], index, all) => {
          const done = times.has(status);
          const current = order?.status === status;
          return (
            <li key={status} aria-current={current ? "step" : undefined} className="relative flex items-start gap-3 pb-3 last:pb-0">
              {index < all.length - 1 && <span aria-hidden="true" className={`absolute top-6 bottom-0 left-[11px] w-0.5 ${times.has(all[index + 1]![0]) ? "bg-ink" : "bg-line"}`} />}
              <span className={`grid size-6 shrink-0 place-items-center rounded-full [&>svg]:size-4 ${current && !cancelled ? "bg-saffron" : done ? "bg-ink text-paper" : "border-2 border-line"}`}>{done && <CheckIcon />}</span>
              <span className={`flex flex-1 justify-between gap-3 ${current ? "font-semibold" : done ? "" : "text-soft"}`}>
                {label}{done && <time className="text-sm font-normal text-soft tabular-nums" dateTime={times.get(status)}>{clock(times.get(status)!)}</time>}
              </span>
            </li>
          );
        })}
      </ol>
      {cancelled && <p className="mt-2 font-semibold text-bad">Cancelled at {clock(times.get("CANCELLED")!)}. Nothing was charged.</p>}
      {!cancelled && <p className="mt-3 text-sm text-soft">Simulated order. It moves faster than a real one, so you can watch all the steps in 5 minutes.</p>}
      {order?.can_cancel && (asking ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span>Cancel this order?</span>
          <button type="button" className="btn btn-quiet px-3 text-bad" onClick={() => void cancel()}>Yes, cancel it</button>
          <button type="button" className="btn btn-quiet px-3" onClick={() => setAsking(false)}>Keep it</button>
        </div>
      ) : <button type="button" className="btn btn-quiet mt-3 px-3" onClick={() => setAsking(true)}>Cancel order</button>)}
      {problem && <p role="alert" className="mt-2 text-sm text-bad">{problem}</p>}
    </section>
  );
}
