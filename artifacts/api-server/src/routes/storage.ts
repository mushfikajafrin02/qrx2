import { Router, type IRouter, type Request, type Response } from "express";
import { Readable } from "stream";
import { eq, or, and } from "drizzle-orm";
import { db, usersTable, doctorsTable, chatMessagesTable, chatConversationsTable, appointmentsTable, appSettingsTable, blogPostsTable, paymentGatewaysTable } from "@workspace/db";
import {
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { verifyAuthToken } from "../lib/token";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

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

// A stored object is publicly readable only if it is referenced as a doctor's
// profile photo (shown to anonymous patients). Otherwise it is private chat
// media, readable only by participants of the owning conversation.
async function canReadObject(objectPath: string, doctorId: number | null): Promise<boolean> {
  const [photoOwner] = await db.select({ id: doctorsTable.id }).from(doctorsTable)
    .where(eq(doctorsTable.photoUrl, objectPath)).limit(1);
  if (photoOwner) return true;
  // The homepage hero background is public (shown to anonymous visitors).
  const [heroOwner] = await db.select({ id: appSettingsTable.id }).from(appSettingsTable)
    .where(eq(appSettingsTable.heroImageUrl, objectPath)).limit(1);
  if (heroOwner) return true;
  // Bangla QR code image is public (shown to all customers at checkout).
  const [qrOwner] = await db.select({ id: paymentGatewaysTable.id }).from(paymentGatewaysTable)
    .where(eq(paymentGatewaysTable.qrImageUrl, objectPath)).limit(1);
  if (qrOwner) return true;
  // Blog cover images are public (shown on the public /blog pages).
  const [blogCover] = await db.select({ id: blogPostsTable.id }).from(blogPostsTable)
    .where(eq(blogPostsTable.coverImageUrl, objectPath)).limit(1);
  if (blogCover) return true;
  if (!doctorId) return false;
  // Appointment lab reports / prescription uploads (patient PHI) are readable
  // only by the owning doctor (assistants share the doctor's id).
  const [apptDoc] = await db.select({ id: appointmentsTable.id }).from(appointmentsTable)
    .where(and(
      eq(appointmentsTable.doctorId, doctorId),
      or(eq(appointmentsTable.labReportUrl, objectPath), eq(appointmentsTable.prescriptionUploadUrl, objectPath)),
    )).limit(1);
  if (apptDoc) return true;
  const [row] = await db.select({ convId: chatMessagesTable.conversationId })
    .from(chatMessagesTable)
    .innerJoin(chatConversationsTable, eq(chatMessagesTable.conversationId, chatConversationsTable.id))
    .where(and(
      eq(chatMessagesTable.attachmentUrl, objectPath),
      or(eq(chatConversationsTable.doctor1Id, doctorId), eq(chatConversationsTable.doctor2Id, doctorId)),
    )).limit(1);
  return !!row;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

/**
 * POST /storage/uploads/request-url
 *
 * Request a presigned URL for file upload.
 * The client sends JSON metadata (name, size, contentType) — NOT the file.
 * Then uploads the file directly to the returned presigned URL.
 */
router.post("/storage/uploads/request-url", async (req: Request, res: Response) => {
  // Doctors/assistants (have doctorId) and admins may request upload URLs.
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
    res.status(400).json({ error: "File exceeds the 5MB limit" });
    return;
  }
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    res.status(400).json({ error: "Unsupported file type" });
    return;
  }

  try {
    const uploadURL = await objectStorageService.getObjectEntityUploadURL();
    const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);

    res.json(
      RequestUploadUrlResponse.parse({
        uploadURL,
        objectPath,
        metadata: { name, size, contentType },
      }),
    );
  } catch (error) {
    req.log.error({ err: error }, "Error generating upload URL");
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

/**
 * GET /storage/public-objects/*
 *
 * Serve public assets from PUBLIC_OBJECT_SEARCH_PATHS.
 * These are unconditionally public — no authentication or ACL checks.
 * IMPORTANT: Always provide this endpoint when object storage is set up.
 */
router.get("/storage/public-objects/*filePath", async (req: Request, res: Response) => {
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

/**
 * GET /storage/objects/*
 *
 * Serve object entities from PRIVATE_OBJECT_DIR.
 * These are served from a separate path from /public-objects and can optionally
 * be protected with authentication or ACL checks based on the use case.
 */
router.get("/storage/objects/*path", async (req: Request, res: Response) => {
  try {
    const raw = req.params.path;
    const wildcardPath = Array.isArray(raw) ? raw.join("/") : raw;
    const objectPath = `/objects/${wildcardPath}`;

    // Authorization: profile photos are public; chat media is restricted to
    // participants of the owning conversation. Unreferenced objects are denied.
    const doc = await getDoctorFromAuth(req.headers.authorization);
    const allowed = await canReadObject(objectPath, doc?.id ?? null);
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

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
