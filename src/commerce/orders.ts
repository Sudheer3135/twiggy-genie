// Order tracking. The status is worked out from saved times, so a server restart loses nothing.
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb } from "../db/client.ts";
import { orderLines, orders, restaurants } from "../db/schema.ts";
import { AppError } from "../errors.ts";

// Seconds after placing. The simulation runs faster than the real ETA so that people can watch it.
export const STAGES = [
  { status: "PLACED", after: 0 },
  { status: "ACCEPTED", after: 20 },
  { status: "PREPARING", after: 60 },
  { status: "OUT_FOR_DELIVERY", after: 180 },
  { status: "DELIVERED", after: 300 },
] as const;
export const CANCEL_WITHIN_SECONDS = 180; // until the food leaves the restaurant
export type OrderStatus = (typeof STAGES)[number]["status"] | "CANCELLED";

export function describeProgress(placedAt: Date, cancelledAt: Date | null, now: Date) {
  const end = cancelledAt ?? now;
  const timeline: { status: OrderStatus; at: string }[] = STAGES
    .map(({ status, after }) => ({ status, time: placedAt.getTime() + after * 1000 }))
    .filter(({ time }, index) => index === 0 || (cancelledAt ? time < end.getTime() : time <= end.getTime()))
    .map(({ status, time }) => ({ status, at: new Date(time).toISOString() }));
  if (cancelledAt) timeline.push({ status: "CANCELLED", at: cancelledAt.toISOString() });
  const cancelUntil = placedAt.getTime() + CANCEL_WITHIN_SECONDS * 1000;
  return {
    status: timeline.at(-1)!.status,
    timeline,
    can_cancel: !cancelledAt && now.getTime() < cancelUntil,
    cancel_until: new Date(cancelUntil).toISOString(),
  };
}

// How long until the status changes by itself. Null when it never will.
export function msToNextStage(placedAt: string, status: OrderStatus, now: number): number | null {
  const next = STAGES[STAGES.findIndex((stage) => stage.status === status) + 1];
  if (status === "CANCELLED" || !next) return null;
  return Math.max(2_000, Date.parse(placedAt) + next.after * 1000 - now + 500); // a little late is better than too early
}

// One clock for everything: the database's. Server processes may disagree by a few seconds.
const dbNow = sql<Date>`clock_timestamp()`.mapWith(orders.placedAt);

export async function trackOrder(userId: string, orderId: string) {
  const db = await getDb();
  const [row] = await db.select({ order: orders, restaurant: restaurants.name, now: dbNow }).from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  // The same answer for "missing" and "belongs to someone else", so ids cannot be probed.
  if (!row) throw new AppError("NOT_FOUND", "Order not found.");
  const lines = await db.select().from(orderLines).where(eq(orderLines.orderId, orderId)).orderBy(asc(orderLines.dishId));
  return {
    order_id: row.order.id,
    restaurant: { id: row.order.restaurantId, name: row.restaurant },
    lines: lines.map((line) => ({
      dish_id: line.dishId, name: line.name, quantity: line.quantity,
      unit_price: line.unitPrice, line_total: line.unitPrice * line.quantity,
    })),
    total: row.order.total,
    eta_minutes: row.order.etaMinutes,
    ...describeProgress(row.order.placedAt, row.order.cancelledAt, row.now),
    simulated: true,
  };
}

export async function cancelOrder(userId: string, orderId: string) {
  // One conditional update: the cutoff check and the change cannot be separated by another request.
  const [cancelled] = await (await getDb()).update(orders).set({ cancelledAt: sql`clock_timestamp()` })
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId), isNull(orders.cancelledAt),
      gt(orders.placedAt, sql`clock_timestamp() - make_interval(secs => ${CANCEL_WITHIN_SECONDS})`)))
    .returning({ id: orders.id });
  const order = await trackOrder(userId, orderId);
  if (!cancelled && order.status !== "CANCELLED") {
    throw new AppError("CANCEL_TOO_LATE", "The food has already left the restaurant, so this order cannot be cancelled.",
      { status: order.status, cancel_until: order.cancel_until });
  }
  return order; // cancelling twice is harmless and gives the same answer
}

export async function listOrders(userId: string) {
  const rows = await (await getDb()).select({ order: orders, restaurant: restaurants.name, now: dbNow }).from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(eq(orders.userId, userId)).orderBy(desc(orders.placedAt), asc(orders.id)).limit(20);
  return rows.map(({ order, restaurant, now }) => ({
    order_id: order.id, restaurant, total: order.total, placed_at: order.placedAt.toISOString(),
    status: describeProgress(order.placedAt, order.cancelledAt, now).status,
  }));
}
