// Typed view of migrations/*.sql for Drizzle queries. The SQL files are the only schema history.
import { boolean, doublePrecision, integer, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { ConversationState } from "../agent/state.ts";
import type { BillSnapshot } from "../../shared/cart.ts";
import type { Allergen, Diet, VegType } from "../../shared/food.ts";

const commerce = pgSchema("commerce");
const at = (name: string) => timestamp(name, { withTimezone: true });

export const users = commerce.table("users", {
  id: uuid().primaryKey().defaultRandom(),
  kind: text().$type<"web" | "eval">().notNull(),
  authSubject: text("auth_subject").unique(),
  diet: text().$type<Diet>().notNull(),
  allergens: text().array().$type<Allergen[]>().notNull(),
  city: text().notNull(),
  address: text().notNull().default(""),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  locationEstimated: boolean("location_estimated").notNull().default(true),
  budget: integer(),
  profileVersion: integer("profile_version").notNull().default(1),
});

export const tokens = commerce.table("tokens", {
  digest: text().primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: at("expires_at").notNull(),
  revokedAt: at("revoked_at"),
});

export const restaurants = commerce.table("restaurants", {
  id: text().primaryKey(),
  name: text().notNull(),
  city: text().notNull(),
  cuisine: text().notNull(),
  description: text().notNull(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  rating: doublePrecision().notNull(),
  openHours: text("open_hours").notNull(),
  isOpen: boolean("is_open").notNull(),
  priceBand: integer("price_band").notNull(),
});

export const dishes = commerce.table("dishes", {
  id: text().primaryKey(),
  restaurantId: text("restaurant_id").notNull(),
  name: text().notNull(),
  vegType: text("veg_type").$type<VegType>().notNull(),
  jainFriendly: boolean("jain_friendly").notNull(),
  spiceLevel: integer("spice_level").notNull(),
  allergens: text().array().notNull(),
  price: integer().notNull(),
  prepMinutes: integer("prep_minutes").notNull(),
  rating: doublePrecision().notNull(),
});

export const carts = commerce.table("carts", {
  userId: uuid("user_id").primaryKey(),
  restaurantId: text("restaurant_id"),
  revision: integer().notNull().default(0),
});

export const cartLines = commerce.table("cart_lines", {
  userId: uuid("user_id").notNull(),
  dishId: text("dish_id").notNull(),
  quantity: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.dishId] })]);

export const confirmations = commerce.table("confirmations", {
  digest: text().primaryKey(),
  userId: uuid("user_id").notNull(),
  cartRevision: integer("cart_revision").notNull(),
  profileVersion: integer("profile_version").notNull(),
  snapshot: jsonb().$type<BillSnapshot>().notNull(),
  total: integer().notNull(),
  secondDigest: text("second_digest"),
  expiresAt: at("expires_at").notNull(),
  replacedAt: at("replaced_at"),
  consumedAt: at("consumed_at"),
});

export const orders = commerce.table("orders", {
  id: text().primaryKey(),
  userId: uuid("user_id").notNull(),
  confirmationDigest: text("confirmation_digest").notNull(),
  restaurantId: text("restaurant_id").notNull(),
  total: integer().notNull(),
  etaMinutes: integer("eta_minutes").notNull(),
  placedAt: at("placed_at").notNull().defaultNow(),
  cancelledAt: at("cancelled_at"),
});

export const rateLimits = commerce.table("rate_limits", {
  key: text().notNull(),
  windowStart: at("window_start").notNull(),
  count: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.key, t.windowStart] })]);

export const orderLines = commerce.table("order_lines", {
  orderId: text("order_id").notNull(),
  dishId: text("dish_id").notNull(),
  name: text().notNull(),
  unitPrice: integer("unit_price").notNull(),
  quantity: integer().notNull(),
}, (t) => [primaryKey({ columns: [t.orderId, t.dishId] })]);

export const conversations = commerce.table("conversations", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  state: jsonb().$type<ConversationState>().notNull(),
  busyUntil: at("busy_until"),
  updatedAt: at("updated_at").notNull().defaultNow(),
});
