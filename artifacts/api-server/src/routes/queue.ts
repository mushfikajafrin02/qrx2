import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, queueEntriesTable, doctorsTable } from "@workspace/db";
import { broadcastQueueUpdate } from "../lib/wsManager";

const router: IRouter = Router();

router.get("/queue", async (req, res): Promise<void> => {
  const { doctorId, date } = req.query as Record<string, string>;
  if (!doctorId) { res.status(400).json({ error: "doctorId required" }); return; }
  const queueDate = date || new Date().toISOString().split("T")[0];

  const entries = await db.select().from(queueEntriesTable)
    .where(and(eq(queueEntriesTable.doctorId, parseInt(doctorId)), eq(queueEntriesTable.queueDate, queueDate)));

  const toEntry = (e: typeof entries[0]) => ({ ...e, createdAt: e.createdAt.toISOString() });

  res.json({
    waiting: entries.filter(e => e.status === "waiting").map(toEntry),
    serving: entries.filter(e => e.status === "serving").map(toEntry),
    seen: entries.filter(e => e.status === "seen").map(toEntry),
    skipped: entries.filter(e => e.status === "skipped").map(toEntry),
    totalToday: entries.length,
  });
});

router.get("/queue/display", async (req, res): Promise<void> => {
  const { doctorId } = req.query as Record<string, string>;
  if (!doctorId) { res.status(400).json({ error: "doctorId required" }); return; }
  const today = new Date().toISOString().split("T")[0];

  const [doc] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, parseInt(doctorId)));
  const entries = await db.select().from(queueEntriesTable)
    .where(and(eq(queueEntriesTable.doctorId, parseInt(doctorId)), eq(queueEntriesTable.queueDate, today)));

  const serving = entries.find(e => e.status === "serving");
  const waiting = entries.filter(e => e.status === "waiting").sort((a, b) => a.serialNo - b.serialNo);

  const breakUntilDate = doc?.breakUntil ? new Date(doc.breakUntil) : null;
  const isOnBreak = doc?.onlineStatus === "busy" && breakUntilDate && breakUntilDate > new Date();

  res.json({
    doctorName: doc?.name ?? "Doctor",
    doctorStatus: doc?.onlineStatus ?? "offline",
    breakUntil: isOnBreak ? breakUntilDate!.toISOString() : null,
    currentSerial: serving?.serialNo ?? null,
    currentPatientName: serving?.patientName ?? null,
    nextPatients: waiting.slice(0, 3).map(e => ({ ...e, createdAt: e.createdAt.toISOString() })),
  });
});

router.post("/queue/:id/call-next", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  const [entry] = await db.select().from(queueEntriesTable).where(eq(queueEntriesTable.id, id));
  if (!entry) { res.status(404).json({ error: "Not found" }); return; }

  await db.update(queueEntriesTable)
    .set({ status: "seen" })
    .where(and(eq(queueEntriesTable.doctorId, entry.doctorId), eq(queueEntriesTable.status, "serving")));

  const waiting = await db.select().from(queueEntriesTable)
    .where(and(eq(queueEntriesTable.doctorId, entry.doctorId), eq(queueEntriesTable.status, "waiting")));
  waiting.sort((a, b) => a.serialNo - b.serialNo);
  const next = waiting[0];
  if (!next) { res.status(404).json({ error: "No waiting patients" }); return; }
  const [updated] = await db.update(queueEntriesTable).set({ status: "serving" }).where(eq(queueEntriesTable.id, next.id)).returning();

  broadcastQueueUpdate(entry.doctorId);
  res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
});

router.post("/queue/:id/serve", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  const [entry] = await db.select().from(queueEntriesTable).where(eq(queueEntriesTable.id, id));
  if (!entry) { res.status(404).json({ error: "Not found" }); return; }

  await db.update(queueEntriesTable)
    .set({ status: "waiting" })
    .where(and(eq(queueEntriesTable.doctorId, entry.doctorId), eq(queueEntriesTable.status, "serving")));

  const [updated] = await db.update(queueEntriesTable).set({ status: "serving" }).where(eq(queueEntriesTable.id, id)).returning();

  broadcastQueueUpdate(entry.doctorId);
  res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
});

router.post("/queue/:id/seen", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  const [updated] = await db.update(queueEntriesTable).set({ status: "seen" }).where(eq(queueEntriesTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }

  broadcastQueueUpdate(updated.doctorId);
  res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
});

router.post("/queue/:id/skip", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  const [updated] = await db.update(queueEntriesTable).set({ status: "skipped" }).where(eq(queueEntriesTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }

  broadcastQueueUpdate(updated.doctorId);
  res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
});

router.post("/queue/:id/recall", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  const [updated] = await db.update(queueEntriesTable).set({ status: "waiting" }).where(eq(queueEntriesTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }

  broadcastQueueUpdate(updated.doctorId);
  res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
});

export default router;
