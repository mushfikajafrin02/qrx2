import { pgTable, serial, text, boolean, timestamp } from "drizzle-orm/pg-core";

// Config-only payment gateway records. No live API calls are made yet — these
// fields exist so the gateways can be wired up later for doctor subscription,
// shop order, and banner/ad payments without another schema migration.
export const PAYMENT_GATEWAYS = [
  "sslcommerz",
  "bkash",
  "nagad",
  "rocket",
  "bangla_qr",
] as const;

export type PaymentGatewayKey = (typeof PAYMENT_GATEWAYS)[number];

export const paymentGatewaysTable = pgTable("payment_gateways", {
  id: serial("id").primaryKey(),
  gateway: text("gateway").notNull().unique(),
  enabled: boolean("enabled").notNull().default(false),
  apiKey: text("api_key"),
  secretKey: text("secret_key"),
  merchantId: text("merchant_id"),
  mode: text("mode").notNull().default("sandbox"), // "sandbox" | "live"
  successUrl: text("success_url"),
  failedUrl: text("failed_url"),
  callbackUrl: text("callback_url"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type PaymentGateway = typeof paymentGatewaysTable.$inferSelect;
