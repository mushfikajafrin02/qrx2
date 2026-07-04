import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, appSettingsTable } from "@workspace/db";
import { getActor, writeAudit } from "../lib/admin";

const router: IRouter = Router();

async function ensureAppSettings() {
  const [existing] = await db.select().from(appSettingsTable).limit(1);
  if (existing) return existing;
  const [created] = await db.insert(appSettingsTable).values({}).returning();
  return created;
}

// Shape returned to the admin UI — secrets (smtpPassword, smsApiKey) are masked.
function publicShape(s: typeof appSettingsTable.$inferSelect) {
  return {
    prescriptionQrEnabled: s.prescriptionQrEnabled,
    smtpHost: s.smtpHost ?? null,
    smtpPort: s.smtpPort ?? null,
    smtpUser: s.smtpUser ?? null,
    smtpFromEmail: s.smtpFromEmail ?? null,
    smtpFromName: s.smtpFromName ?? null,
    smtpEnabled: s.smtpEnabled,
    smsProvider: s.smsProvider ?? null,
    smsSenderId: s.smsSenderId ?? null,
    smsEnabled: s.smsEnabled,
    smtpConfigured: !!(s.smtpHost && s.smtpUser && s.smtpPassword),
    smsConfigured: !!(s.smsProvider && s.smsApiKey),
    monthlySubscriptionFee: s.monthlySubscriptionFee,
    autoApproveOnPayment: s.autoApproveOnPayment,
    manualPaymentEnabled: s.manualPaymentEnabled,
    admin2faEnabled: s.admin2faEnabled,
    admin2faMethod: s.admin2faMethod,
    admin2faOtpExpiryMinutes: s.admin2faOtpExpiryMinutes,
    admin2faMobileApiUrl: s.admin2faMobileApiUrl ?? null,
    admin2faMobileConfigured: !!(s.admin2faMobileApiUrl && s.admin2faMobileApiKey),
  };
}

router.get("/admin/settings", async (req, res): Promise<void> => {
  const actor = await getActor(req.headers.authorization);
  if (actor.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }
  const settings = await ensureAppSettings();
  res.json(publicShape(settings));
});

router.put("/admin/settings", async (req, res): Promise<void> => {
  const actor = await getActor(req.headers.authorization);
  if (actor.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }
  const current = await ensureAppSettings();
  const b = req.body ?? {};
  const updates: Record<string, unknown> = {};
  if (typeof b.prescriptionQrEnabled === "boolean") updates.prescriptionQrEnabled = b.prescriptionQrEnabled;
  if (b.smtpHost !== undefined) updates.smtpHost = b.smtpHost || null;
  if (b.smtpPort !== undefined) updates.smtpPort = b.smtpPort ? parseInt(String(b.smtpPort)) : null;
  if (b.smtpUser !== undefined) updates.smtpUser = b.smtpUser || null;
  // Only overwrite secret when a non-empty value is provided.
  if (b.smtpPassword) updates.smtpPassword = b.smtpPassword;
  if (b.smtpFromEmail !== undefined) updates.smtpFromEmail = b.smtpFromEmail || null;
  if (b.smtpFromName !== undefined) updates.smtpFromName = b.smtpFromName || null;
  if (typeof b.smtpEnabled === "boolean") updates.smtpEnabled = b.smtpEnabled;
  if (b.smsProvider !== undefined) updates.smsProvider = b.smsProvider || null;
  if (b.smsApiKey) updates.smsApiKey = b.smsApiKey;
  if (b.smsSenderId !== undefined) updates.smsSenderId = b.smsSenderId || null;
  if (typeof b.smsEnabled === "boolean") updates.smsEnabled = b.smsEnabled;
  // Subscription billing settings
  if (b.monthlySubscriptionFee !== undefined && Number.isFinite(Number(b.monthlySubscriptionFee))) {
    updates.monthlySubscriptionFee = Number(b.monthlySubscriptionFee);
  }
  if (typeof b.autoApproveOnPayment === "boolean") updates.autoApproveOnPayment = b.autoApproveOnPayment;
  if (typeof b.manualPaymentEnabled === "boolean") updates.manualPaymentEnabled = b.manualPaymentEnabled;
  // Master Admin 2-step verification
  if (typeof b.admin2faEnabled === "boolean") updates.admin2faEnabled = b.admin2faEnabled;
  if (b.admin2faMethod === "email" || b.admin2faMethod === "mobile") updates.admin2faMethod = b.admin2faMethod;
  if (b.admin2faOtpExpiryMinutes !== undefined && Number.isFinite(Number(b.admin2faOtpExpiryMinutes))) {
    updates.admin2faOtpExpiryMinutes = Math.min(60, Math.max(1, Number(b.admin2faOtpExpiryMinutes)));
  }
  if (b.admin2faMobileApiUrl !== undefined) updates.admin2faMobileApiUrl = b.admin2faMobileApiUrl || null;
  if (b.admin2faMobileApiKey) updates.admin2faMobileApiKey = b.admin2faMobileApiKey;

  const [settings] = await db.update(appSettingsTable).set(updates)
    .where(eq(appSettingsTable.id, current.id)).returning();
  await writeAudit(actor, "update", "settings", current.id);
  res.json(publicShape(settings));
});

export default router;
