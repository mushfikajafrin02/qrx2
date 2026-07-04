import { db, usersTable, doctorsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

export async function seedDefaultUsers() {
  try {
    // 1. Seed admin
    const [existingAdmin] = await db.select().from(usersTable).where(eq(usersTable.email, "admin@qrx.com.bd"));
    if (!existingAdmin) {
      await db.insert(usersTable).values({ email: "admin@qrx.com.bd", password: "admin123", name: "Admin", role: "admin" });
      logger.info("Seeded default admin user");
    }

    // 2. Seed doctor user + doctors table entry (linked)
    let [doctorUser] = await db.select().from(usersTable).where(eq(usersTable.email, "amir@example.com"));
    if (!doctorUser) {
      [doctorUser] = await db.insert(usersTable).values({
        email: "amir@example.com", password: "doctor123", name: "Dr. Amir Hossain", role: "doctor",
      }).returning();
      logger.info("Seeded default doctor user");
    }

    // Ensure doctor has a doctors table entry and doctorId is linked
    if (doctorUser) {
      let [doctorProfile] = doctorUser.doctorId
        ? await db.select().from(doctorsTable).where(eq(doctorsTable.id, doctorUser.doctorId))
        : [];

      if (!doctorProfile) {
        // Create doctor profile entry
        [doctorProfile] = await db.insert(doctorsTable).values({
          name: "Dr. Amir Hossain",
          email: "amir@example.com",
          phone: "01700000000",
          degree: "MBBS, FCPS",
          chamberAddress: "QRX Medical Center, Dhaka",
          visitingTime: "Sat-Thu: 10am-2pm",
          consultationFee: 500,
          bmdcNumber: "A-12345",
          bmdcValidityYears: 3,
          approvalStatus: "approved",
          userId: doctorUser.id,
          isVerified: true,
        }).returning();
        logger.info("Seeded default doctor profile");
      }

      // Link users.doctorId if not already set
      if (doctorProfile && doctorUser.doctorId !== doctorProfile.id) {
        await db.update(usersTable)
          .set({ doctorId: doctorProfile.id })
          .where(eq(usersTable.id, doctorUser.id));
        logger.info(`Linked doctor user ${doctorUser.email} → doctors.id=${doctorProfile.id}`);
      }
    }

    // 3. Seed patient
    const [existingPatient] = await db.select().from(usersTable).where(eq(usersTable.email, "patient@example.com"));
    if (!existingPatient) {
      await db.insert(usersTable).values({ email: "patient@example.com", password: "patient123", name: "Test Patient", role: "patient" });
      logger.info("Seeded default patient user");
    }

  } catch (err) {
    logger.warn({ err }, "seed: could not seed default users (non-fatal)");
  }
}
