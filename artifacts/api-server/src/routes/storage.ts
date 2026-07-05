import { Router, type IRouter, type Request, type Response } from "express";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createReadStream, createWriteStream } from "fs";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { eq, or, and } from "drizzle-orm";
import {
  db, usersTable, doctorsTable, chatMessagesTable, chatConversationsTable,
  appointmentsTable, appSettingsTable, blogPostsTable, paymentGatewaysTable,
} from "@workspace/db";
import { RequestUploadUrlBody, RequestUploadUrlResponse } from "@workspace/api-zod";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { verifyAuthToken } from "../lib/token";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

// ── Local-disk fallback ─────────────────────────────────────────────────────
// When PRIVATE_OBJECT_DIR is not configured (no Replit Object Storage bucket),
// files are stored on the repl's persistent filesystem under local-uploads/.
// This lets uploads work in development and on replits without Object Storage.
const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "local-uploads");

function isLocalMode(): boolean {
  return !process.env.PRIVATE_OBJECT_DIR;
}

async function ensureLocalUploadDir() {
  await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
}

// ── Auth helpers ─────────────────────────────────────────────────────────────
async function getDoctorFromAuth(auth: string | undefined) {
  const claims = verifyAuthToken(auth);
  if (!claims) return null;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, claims.userId));
    if (!user?.doctorId) return null;
    const [doc] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, user.doctorId));
    return doc ?? null;
  } catch { return null; }
}

async function getUserFromAuth(auth: string | undefined) {
  const claims = verifyAuthToken(auth);
  if (!claims) return null;
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, claims.userId));
    return user ?? null;
  } catch { return null; }
}

/**
 * Returns true if objectPath may be served to the requesting doctor/user.
 * Public assets (profile photos, QR codes, hero images, blog covers, shop
 * product images) are readable by anyone.  Private PHI (chat media, lab
 * reports, prescription uploads) is restricted to the owning doctor.
 */
async function canReadObject(objectPath: string, doctorId: number | null): Promise<boolean> {
  // Doctor profile photos — public (shown on search results / detail pages).
  const [photoOwner] = await db.select({ id: doctorsTable.id }).from(doctorsTable)
    .where(eq(doctorsTable.photoUrl, objectPath)).limit(1);
  if (photoOwner) return true;

  // User profile pictures — public (shown on their profile).
  const [userPhotoOwner] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(eq(usersTable.profilePicture, objectPath)).limit(1);
  if (userPhotoOwner) return true;

  // Homepage hero background — public.
  const [heroOwner] = await db.select({ id: appSettingsTable.id }).from(appSettingsTable)
    .where(eq(appSettingsTable.heroImageUrl, objectPath)).limit(1);
  if (heroOwner) return true;

  // Bangla QR code image — public (shown at checkout).
  const [qrOwner] = await db.select({ id: paymentGatewaysTable.id }).from(paymentGatewaysTable)
    .where(eq(paymentGatewaysTable.qrImageUrl, objectPath)).limit(1);
  if (qrOwner) return true;

  // Blog cover images — public.
  const [blogCover] = await db.select({ id: blogPostsTable.id }).from(blogPostsTable)
    .where(eq(blogPostsTable.coverImageUrl, objectPath)).limit(1);
  if (blogCover) return true;

  // Shop product images — public.
  // (shop_products table imageUrl column)
  // We do a raw check via any table that stores product images:
  try {
    const { shopProductsTable } = await import("@workspace/db");
    const [productImg] = await db.select({ id: shopProductsTable.id }).from(shopProductsTable)
      .where(eq(shopProductsTable.imageUrl, objectPath)).limit(1);
    if (productImg) return true;
  } catch { /* table may not exist in older schema — ignore */ }

  if (!doctorId) return false;

  // Appointment lab reports / prescription uploads — doctor-restricted.
  const [apptDoc] = await db.select({ id: appointmentsTable.id }).from(appointmentsTable)
    .where(and(
      eq(appointmentsTable.doctorId, doctorId),
      or(
        eq(appointmentsTable.labReportUrl, objectPath),
        eq(appointmentsTable.prescriptionUploadUrl, objectPath),
      ),
    )).limit(1);
  if (apptDoc) return true;

  // Chat media — restricted to conversation participants.
  const [row] = await db.select({ convId: chatMessagesTable.conversationId })
    .from(chatMessagesTable)
    .innerJoin(chatConversationsTable, eq(chatMessagesTable.conversationId, chatConversationsTable.id))
    .where(and(
      eq(chatMessagesTable.attachmentUrl, objectPath),
      or(
        eq(chatConversationsTable.doctor1Id, doctorId),
        eq(chatConversationsTable.doctor2Id, doctorId),
      ),
    )).limit(1);
  return !!row;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

// ─────────────────────────────────────────────────────────────────────────────
// POST /storage/uploads/request-url
// Returns either a GCS presigned URL (when Object Storage is configured) or a
// direct upload URL pointing at this same server (local-disk fallback).
// ─────────────────────────────────────────────────────────────────────────────
router.post("/storage/uploads/request-url", async (req: Request, res: Response) => {
  const user = await getUserFromAuth(req.headers.authorization);
  if (!user || (user.role !== "admin" && !user.doctorId)) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }

  const { name, size, contentType } = parsed.data;
  if (typeof size === "number" && (size <= 0 || size > MAX_UPLOAD_BYTES)) {
    res.status(400).json({ error: "File exceeds the 5 MB limit" });
    return;
  }
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    res.status(400).json({ error: "Unsupported file type" });
    return;
  }

  try {
    if (isLocalMode()) {
      // ── Local-disk path ────────────────────────────────────────────────────
      // The browser fetches this relative URL which resolves to the same origin
      // and is proxied by Vite → port 8080 in dev, or hits the API directly in
      // production.  We skip Zod's .parse() here because RequestUploadUrlResponse
      // expects a full https:// URL (written for GCS presigned URLs) and a relative
      // path intentionally won't satisfy that schema.
      await ensureLocalUploadDir();
      const uuid = randomUUID();
      const uploadURL = `/api/storage/uploads/direct/${uuid}`;
      const objectPath = `/objects/uploads/${uuid}`;
      res.json({ uploadURL, objectPath, metadata: { name, size, contentType } });
    } else {
      // ── GCS path (Replit Object Storage configured) ────────────────────────
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
      res.json(RequestUploadUrlResponse.parse({ uploadURL, objectPath, metadata: { name, size, contentType } }));
    }
  } catch (error) {
    req.log.error({ err: error }, "Error generating upload URL");
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /storage/uploads/direct/:uuid  (local-disk fallback only)
// Receives the raw file body PUT by the browser and saves it to local-uploads/.
// No auth required here — the UUID is the secret (like a presigned URL).
// ─────────────────────────────────────────────────────────────────────────────
router.put("/storage/uploads/direct/:uuid", async (req: Request, res: Response) => {
  if (!isLocalMode()) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const { uuid } = req.params;
  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    res.status(400).json({ error: "Invalid upload ID" });
    return;
  }

  try {
    await ensureLocalUploadDir();
    const filePath = path.join(LOCAL_UPLOAD_DIR, uuid);
    const contentType = req.headers["content-type"] || "application/octet-stream";

    // Stream body → file
    await pipeline(req, createWriteStream(filePath));

    // Save content-type so we can serve the right MIME later
    await fs.writeFile(
      filePath + ".meta",
      JSON.stringify({ contentType }),
      "utf-8",
    );

    res.json({ ok: true });
  } catch (error) {
    req.log.error({ err: error }, "Error saving uploaded file");
    res.status(500).json({ error: "Failed to save file" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /storage/public-objects/*filePath
// Serve public assets from PUBLIC_OBJECT_SEARCH_PATHS (GCS only).
// ─────────────────────────────────────────────────────────────────────────────
router.get("/storage/public-objects/*filePath", async (req: Request, res: Response) => {
  if (isLocalMode()) {
    res.status(404).json({ error: "Public objects not available in local storage mode" });
    return;
  }
  try {
    const raw = req.params.filePath;
    const filePath = Array.isArray(raw) ? raw.join("/") : raw;
    const file = await objectStorageService.searchPublicObject(filePath);
    if (!file) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    const response = await objectStorageService.downloadObject(file);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    req.log.error({ err: error }, "Error serving public object");
    res.status(500).json({ error: "Failed to serve public object" });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /storage/objects/*path
// Serve stored objects.  Checks access control before serving.
// In local-disk mode: reads from local-uploads/<uuid>.
// In GCS mode: proxies from the GCS bucket.
// ─────────────────────────────────────────────────────────────────────────────
router.get("/storage/objects/*path", async (req: Request, res: Response) => {
  try {
    const raw = req.params.path;
    const wildcardPath = Array.isArray(raw) ? raw.join("/") : raw;
    const objectPath = `/objects/${wildcardPath}`;

    const doc = await getDoctorFromAuth(req.headers.authorization);
    const allowed = await canReadObject(objectPath, doc?.id ?? null);
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (isLocalMode()) {
      // ── Local-disk path ────────────────────────────────────────────────────
      // objectPath is /objects/uploads/<uuid>  → uuid is the last segment
      const segments = objectPath.split("/").filter(Boolean);
      const uuid = segments[segments.length - 1];
      const filePath = path.join(LOCAL_UPLOAD_DIR, uuid);

      try {
        await fs.access(filePath);
      } catch {
        res.status(404).json({ error: "File not found" });
        return;
      }

      let contentType = "application/octet-stream";
      try {
        const meta = JSON.parse(await fs.readFile(filePath + ".meta", "utf-8"));
        contentType = meta.contentType || contentType;
      } catch { /* no meta — use default */ }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      createReadStream(filePath).pipe(res);
      return;
    }

    // ── GCS path ──────────────────────────────────────────────────────────────
    const objectFile = await objectStorageService.getObjectEntityFile(objectPath);
    const response = await objectStorageService.downloadObject(objectFile);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (response.body) {
      const nodeStream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      req.log.warn({ err: error }, "Object not found");
      res.status(404).json({ error: "Object not found" });
      return;
    }
    req.log.error({ err: error }, "Error serving object");
    res.status(500).json({ error: "Failed to serve object" });
  }
});

export default router;
