import { Router, type IRouter } from "express";
import { eq, or, and, isNull } from "drizzle-orm";
import { db, rxTemplatesTable, usersTable, doctorsTable } from "@workspace/db";
import { verifyAuthToken } from "../lib/token";

const router: IRouter = Router();

async function getDoctorId(auth: string | undefined): Promise<number | null> {
  const claims = verifyAuthToken(auth);
  if (!claims) return null;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, claims.userId));
    return user?.doctorId ?? null;
  } catch { return null; }
}

const BUILTIN_TEMPLATES = [
  { type: "dose", title: "১+০+০", content: "১+০+০" },
  { type: "dose", title: "০+১+০", content: "০+১+০" },
  { type: "dose", title: "০+০+১", content: "০+০+১" },
  { type: "dose", title: "১+০+১", content: "১+০+১" },
  { type: "dose", title: "১+১+০", content: "১+১+০" },
  { type: "dose", title: "০+১+১", content: "০+১+১" },
  { type: "dose", title: "১+১+১", content: "১+১+১" },
  { type: "dose", title: "১ চামচ দিনে ৩ বার", content: "১ চামচ দিনে ৩ বার" },
  { type: "dose", title: "প্রয়োজনে ১টি", content: "প্রয়োজনে ১টি" },
  { type: "cc", title: "জ্বর, মাথাব্যথা", content: "জ্বর, মাথাব্যথা, শরীর ব্যথা" },
  { type: "cc", title: "কাশি, সর্দি", content: "কাশি, সর্দি, গলাব্যথা" },
  { type: "cc", title: "পেটব্যথা, বমি", content: "পেটব্যথা, বমি, ডায়রিয়া" },
  { type: "cc", title: "বুকে ব্যথা", content: "বুকে ব্যথা, শ্বাসকষ্ট" },
  { type: "cc", title: "ডায়াবেটিস ফলো-আপ", content: "ডায়াবেটিস নিয়মিত ফলো-আপ, রক্তের শর্করা নিয়ন্ত্রণে নেই" },
  { type: "oe", title: "স্বাভাবিক পরীক্ষা", content: "General condition fair. BP normal. Heart: S1S2 heard. Chest: clear. Abdomen: soft, non-tender." },
  { type: "oe", title: "জ্বরের পরীক্ষা", content: "Febrile. Temp elevated. Throat congested. Tonsils enlarged. Chest: clear." },
  { type: "ix", title: "CBC + Urine R/E", content: "CBC, Urine R/E" },
  { type: "ix", title: "ডায়াবেটিস প্যানেল", content: "FBS, 2hr ABF, HbA1c, Lipid Profile, Creatinine, Urine R/E" },
  { type: "ix", title: "কার্ডিয়াক প্যানেল", content: "ECG, Echocardiography, CBC, Lipid Profile, Troponin I" },
  { type: "ix", title: "লিভার ফাংশন", content: "LFT (SGPT, SGOT, Bilirubin, ALP), CBC, PT/INR" },
  { type: "advice", title: "Diabetic Advice", content: "নিয়মিত রক্তের শর্করা মাপুন\nচিনি ও মিষ্টি খাবার এড়িয়ে চলুন\nনিয়মিত হাঁটুন (৩০ মিনিট)\nওষুধ নিয়মিত খান, বাদ দেবেন না" },
  { type: "advice", title: "Rest and Fluid", content: "প্রচুর পানি পান করুন (দিনে ৮-১০ গ্লাস)\n২-৩ দিন বিশ্রাম নিন\nহালকা খাবার খান\nঠান্ডা পানি এড়িয়ে চলুন" },
  { type: "advice", title: "URTI Advice", content: "গরম পানি পান করুন\nলবণ গরম পানিতে গার্গল করুন\nধূলো-ধোঁয়া এড়িয়ে চলুন\nবিশ্রাম নিন" },
  { type: "advice", title: "Hypertension", content: "লবণ কম খান\nনিয়মিত BP মাপুন\nমানসিক চাপ কমান\nওষুধ প্রতিদিন নিন" },
  { type: "protocol", title: "Fever Protocol", content: "Paracetamol 500mg — ১+১+১ — ৫ দিন\nমেট্রোনিডাজল ৪০০mg — ১+১+১ — ৫ দিন (প্রয়োজনে)\nপ্রচুর পানি ও বিশ্রাম" },
  { type: "protocol", title: "Gastritis Protocol", content: "Omeprazole 20mg — ০+০+১ — ১৪ দিন\nAntacid syrup — প্রয়োজনে\nমশলাদার খাবার এড়িয়ে চলুন" },
];

router.get("/rx-templates", async (req, res): Promise<void> => {
  const doctorId = await getDoctorId(req.headers.authorization);
  const { type } = req.query as Record<string, string>;

  const builtins = BUILTIN_TEMPLATES
    .filter(t => !type || t.type === type)
    .map((t, i) => ({ id: -(i + 1), doctorId: null, ...t, createdAt: new Date().toISOString() }));

  if (!doctorId) {
    res.json(builtins);
    return;
  }

  const custom = await db.select().from(rxTemplatesTable).where(
    and(eq(rxTemplatesTable.doctorId, doctorId), type ? eq(rxTemplatesTable.type, type) : undefined as any)
  );

  const filtered = type ? builtins.filter(t => t.type === type) : builtins;
  res.json([...filtered, ...custom]);
});

router.post("/rx-templates", async (req, res): Promise<void> => {
  const doctorId = await getDoctorId(req.headers.authorization);
  if (!doctorId) { res.status(401).json({ error: "Not authenticated" }); return; }
  const { type, title, content, department, isFavorite } = req.body;
  if (!type || !title || !content) { res.status(400).json({ error: "type, title, content required" }); return; }
  const [tmpl] = await db.insert(rxTemplatesTable).values({
    doctorId, type, title, content,
    department: department ?? null,
    isFavorite: isFavorite ?? false,
  }).returning();
  res.status(201).json(tmpl);
});

router.put("/rx-templates/:id", async (req, res): Promise<void> => {
  const doctorId = await getDoctorId(req.headers.authorization);
  if (!doctorId) { res.status(401).json({ error: "Not authenticated" }); return; }
  const id = parseInt(req.params.id);
  const { title, content, department, isFavorite } = req.body;
  const updates: Record<string, unknown> = {};
  if (title !== undefined) updates.title = title;
  if (content !== undefined) updates.content = content;
  if (department !== undefined) updates.department = department;
  if (isFavorite !== undefined) updates.isFavorite = isFavorite;
  const [tmpl] = await db.update(rxTemplatesTable).set(updates)
    .where(and(eq(rxTemplatesTable.id, id), eq(rxTemplatesTable.doctorId, doctorId))).returning();
  if (!tmpl) { res.status(404).json({ error: "Not found" }); return; }
  res.json(tmpl);
});

router.delete("/rx-templates/:id", async (req, res): Promise<void> => {
  const doctorId = await getDoctorId(req.headers.authorization);
  if (!doctorId) { res.status(401).json({ error: "Not authenticated" }); return; }
  const id = parseInt(req.params.id);
  await db.delete(rxTemplatesTable).where(and(eq(rxTemplatesTable.id, id), eq(rxTemplatesTable.doctorId, doctorId)));
  res.json({ message: "Deleted" });
});

export default router;
