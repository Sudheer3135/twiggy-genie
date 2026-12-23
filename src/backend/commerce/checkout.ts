// Consent. preview_order writes down exactly what the user saw. place_order spends that record once.
import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { digest, newSecret } from "../auth/tokens.ts";
import { getDb } from "../db/client.ts";
import { cartLines, carts, confirmations, orderLines, orders } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { assertCartAllowed, loadCart, lockCart } from "./cart.ts";
import type { BillSnapshot, CartView } from "../../shared/cart.ts";

export const CONFIRMATION_MINUTES = 5;
export const SECOND_CONFIRMATION_ABOVE = 2000; // rupees; exactly 2,000 needs only one confirmation

const toSnapshot = (view: CartView): BillSnapshot => ({
  restaurant_id: view.restaurant!.id, lines: view.lines, total: view.total, eta_minutes: view.eta_minutes!,
});

// Compares field by field, because Postgres jsonb does not keep the original key order.
const sameBill = (a: BillSnapshot, b: BillSnapshot) =>
  a.restaurant_id === b.restaurant_id && a.total === b.total && a.eta_minutes === b.eta_minutes
  && a.lines.length === b.lines.length
  && a.lines.every((line, i) => line.dish_id === b.lines[i]!.dish_id && line.name === b.lines[i]!.name
    && line.quantity === b.lines[i]!.quantity && line.unit_price === b.lines[i]!.unit_price);

export async function previewOrder(userId: string) {
  return (await getDb()).transaction(async (tx) => {
    const { cart, user } = await lockCart(tx, userId);
    const loaded = await loadCart(tx, user);
    if (loaded.view.lines.length === 0) throw new AppError("EMPTY_CART", "Your cart is empty.");
    assertCartAllowed(user, loaded);

    // Only the newest bill can be approved.
    await tx.update(confirmations).set({ replacedAt: new Date() })
      .where(and(eq(confirmations.userId, userId), isNull(confirmations.consumedAt), isNull(confirmations.replacedAt)));

    const confirmationId = newSecret("cf_");
    const expiresAt = new Date(Date.now() + CONFIRMATION_MINUTES * 60_000);
    await tx.insert(confirmations).values({
      digest: digest(confirmationId), userId, cartRevision: cart.revision, profileVersion: user.profileVersion,
      snapshot: toSnapshot(loaded.view), total: loaded.view.total, expiresAt,
    });
    return {
      bill: loaded.view,
      confirmation_id: confirmationId,
      expires_at: expiresAt.toISOString(),
      confirmations_required: loaded.view.total > SECOND_CONFIRMATION_ABOVE ? 2 : 1,
      next_step: "Show this bill to the user. Call place_order only after they clearly say yes to it.",
      safety_note: "Diet and allergy checks are based on listed allergens. The kitchen may handle other foods.",
    };
  });
}

type Placed = { order_id: string; status: "PLACED"; total: number; eta_minutes: number };
type NeedsSecond = { secondConfirmationId: string; total: number };

export async function placeOrder(userId: string, confirmationId: string, secondConfirmationId?: string): Promise<Placed> {
  const result = await (await getDb()).transaction(async (tx): Promise<Placed | NeedsSecond> => {
    // The cart lock makes simultaneous calls wait in line. The second one then finds a used confirmation.
    const { cart, user } = await lockCart(tx, userId);
    const key = digest(confirmationId);
    const [saved] = await tx.select().from(confirmations)
      .where(and(eq(confirmations.digest, key), eq(confirmations.userId, userId))).for("update");

    if (!saved) throw new AppError("CONFIRMATION_INVALID", "This confirmation is not valid.");
    if (saved.consumedAt) throw new AppError("CONFIRMATION_USED", "This confirmation was already used.");
    if (saved.replacedAt || saved.cartRevision !== cart.revision || saved.profileVersion !== user.profileVersion) {
      throw new AppError("STALE_PREVIEW", "The cart or profile changed after this bill. Preview again.");
    }
    if (saved.expiresAt <= new Date()) throw new AppError("CONFIRMATION_EXPIRED", "This bill expired. Preview again.");

    const loaded = await loadCart(tx, user);
    if (loaded.view.lines.length === 0) throw new AppError("EMPTY_CART", "Your cart is empty.");
    assertCartAllowed(user, loaded);
    const bill = toSnapshot(loaded.view);
    if (!sameBill(bill, saved.snapshot)) throw new AppError("STALE_PREVIEW", "A price or detail changed. Preview again.");

    if (bill.total > SECOND_CONFIRMATION_ABOVE) {
      const approved = secondConfirmationId !== undefined && saved.secondDigest === digest(secondConfirmationId);
      if (!approved) {
        const challenge = newSecret("c2_");
        await tx.update(confirmations).set({ secondDigest: digest(challenge) }).where(eq(confirmations.digest, key));
        return { secondConfirmationId: challenge, total: bill.total }; // returned, not thrown, so it is saved
      }
    }

    const orderId = `ORD-${randomBytes(9).toString("hex").toUpperCase()}`;
    await tx.update(confirmations).set({ consumedAt: new Date() }).where(eq(confirmations.digest, key));
    await tx.insert(orders).values({
      id: orderId, userId, confirmationDigest: key, restaurantId: bill.restaurant_id,
      total: bill.total, etaMinutes: bill.eta_minutes,
    });
    await tx.insert(orderLines).values(bill.lines.map((line) => ({
      orderId, dishId: line.dish_id, name: line.name, unitPrice: line.unit_price, quantity: line.quantity,
    })));
    await tx.delete(cartLines).where(eq(cartLines.userId, userId));
    await tx.update(carts).set({ restaurantId: null, revision: sql`${carts.revision} + 1` }).where(eq(carts.userId, userId));
    return { order_id: orderId, status: "PLACED", total: bill.total, eta_minutes: bill.eta_minutes };
  });

  if ("order_id" in result) return result;
  throw new AppError("SECOND_CONFIRMATION_REQUIRED",
    `This order is ₹${result.total}, above ₹${SECOND_CONFIRMATION_ABOVE}. Ask the user to confirm once more. No order was placed.`,
    { total: result.total, second_confirmation_id: result.secondConfirmationId });
}
