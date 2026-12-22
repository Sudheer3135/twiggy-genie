export type CartLine = {
  dish_id: string; name: string; quantity: number; unit_price: number; line_total: number;
};
export type CartView = {
  revision: number;
  restaurant: { id: string; name: string } | null;
  lines: CartLine[];
  total: number;
  eta_minutes: number | null;
  budget: number | null;
  budget_remaining: number | null;
};
// Exactly what the user saw on the bill. Checkout must match this or it is refused.
export type BillSnapshot = { restaurant_id: string; lines: CartLine[]; total: number; eta_minutes: number };
