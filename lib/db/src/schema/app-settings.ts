import { pgTable, serial, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const appSettingsTable = pgTable("app_settings", {
  id: serial("id").primaryKey(),
  // Admin-level global toggle for prescription QR display. Effective QR on a
  // printout is this AND the per-doctor showQr flag.
  prescriptionQrEnabled: boolean("prescription_qr_enabled").notNull().default(true),
  // Master-admin broadcast notice shown on doctor dashboards.
  noticeText: text("notice_text"),
  noticeEnabled: boolean("notice_enabled").notNull().default(false),
  // Homepage hero background (admin-managed). Object path for the image plus
  // an overlay color + opacity (0-100) to control contrast over the image.
  heroImageUrl: text("hero_image_url"),
  heroOverlayColor: text("hero_overlay_color").notNull().default("#0f172a"),
  heroOverlayOpacity: integer("hero_overlay_opacity").notNull().default(40),
  // Admin-configurable site theme colors (hex). Null/empty = use the built-in
  // default. Applied at runtime by overriding CSS variables for the active
  // light/dark mode. Separate values per mode so each can be tuned.
  themeColorsEnabled: boolean("theme_colors_enabled").notNull().default(false),
  themePrimaryLight: text("theme_primary_light"),
  themePrimaryDark: text("theme_primary_dark"),
  themeBgLight: text("theme_bg_light"),
  themeBgDark: text("theme_bg_dark"),
  doctorCardLight: text("doctor_card_light"),
  doctorCardDark: text("doctor_card_dark"),
  // SMTP email config (admin-managed; falls back to env when null).
  smtpHost: text("smtp_host"),
  smtpPort: integer("smtp_port"),
  smtpUser: text("smtp_user"),
  smtpPassword: text("smtp_password"),
  smtpFromEmail: text("smtp_from_email"),
  smtpFromName: text("smtp_from_name"),
  smtpEnabled: boolean("smtp_enabled").notNull().default(false),
  // SMS provider config (admin-managed).
  smsProvider: text("sms_provider"),
  smsApiKey: text("sms_api_key"),
  smsSenderId: text("sms_sender_id"),
  smsEnabled: boolean("sms_enabled").notNull().default(false),
  shopEnabled: boolean("shop_enabled").notNull().default(true),
  // Subscription billing settings
  monthlySubscriptionFee: integer("monthly_subscription_fee").notNull().default(500),
  autoApproveOnPayment: boolean("auto_approve_on_payment").notNull().default(false),
  // Manual payment (bank transfer / cash / offline) is always available as a
  // fallback method alongside the online gateways below.
  manualPaymentEnabled: boolean("manual_payment_enabled").notNull().default(true),
  // Master Admin 2-step verification (login OTP). Method "email" is live now;
  // "mobile" is configurable/future-ready and requires an SMS OTP provider
  // (apiUrl/apiKey) to be set before it can be used.
  admin2faEnabled: boolean("admin_2fa_enabled").notNull().default(false),
  admin2faMethod: text("admin_2fa_method").notNull().default("email"),
  admin2faOtpExpiryMinutes: integer("admin_2fa_otp_expiry_minutes").notNull().default(10),
  admin2faMobileApiUrl: text("admin_2fa_mobile_api_url"),
  admin2faMobileApiKey: text("admin_2fa_mobile_api_key"),
  // Site branding — logo, favicon, footer logo (admin-managed). Object storage
  // paths; null = fall back to the built-in QRX wordmark/icon.
  siteLogoUrl: text("site_logo_url"),
  siteLogoWidth: integer("site_logo_width").notNull().default(32),
  siteLogoHeight: integer("site_logo_height").notNull().default(32),
  faviconUrl: text("favicon_url"),
  footerLogoUrl: text("footer_logo_url"),
  // Footer content — editable text shown in the public site footer.
  // Null values fall back to built-in defaults in the frontend.
  footerSiteName: text("footer_site_name"),
  footerTagline: text("footer_tagline"),
  footerCopyrightText: text("footer_copyright_text"),
  footerAbout: text("footer_about"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertAppSettingsSchema = createInsertSchema(appSettingsTable).omit({ id: true, updatedAt: true });
export type InsertAppSettings = z.infer<typeof insertAppSettingsSchema>;
export type AppSettings = typeof appSettingsTable.$inferSelect;
