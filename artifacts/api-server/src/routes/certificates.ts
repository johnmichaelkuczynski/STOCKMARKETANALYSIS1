import { course } from "../lib/courseFiles";
import { Router, type IRouter, type Request, type Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { asc, eq, sql } from "drizzle-orm";
import { assignmentsTable, attemptsTable, db } from "@workspace/db";
import {
  GetMyCertificateResponse,
  VerifyCertificateResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
const courseCode = () => `sma${Number(course().id.slice(7))}`;
const PASSING_GRADE = 70;

type CertificateRow = {
  serial: string;
  clerk_user_id: string;
  learner_name: string;
  course_name: string;
  grade_percent: number;
  issued_at: Date | string;
};

// A signed browser cookie keeps certificate downloads private without an account.
function certificateOwner(req: Request, res: Response): string {
  let visitor = req.signedCookies?.course_visitor;
  if (typeof visitor !== "string" || !/^[0-9a-f-]{36}$/i.test(visitor)) {
    visitor = randomUUID();
    res.cookie("course_visitor", visitor, {
      signed: true, httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });
  }
  return `anon:${visitor}`;
}

function publicCertificate(row: CertificateRow) {
  return {
    serial: row.serial,
    learnerName: row.learner_name,
    courseName: row.course_name,
    gradePercent: Number(row.grade_percent),
    issuedAt: new Date(row.issued_at),
  };
}

async function courseCompletion() {
  const assignments = await db
    .select({ id: assignmentsTable.id })
    .from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1))
    .orderBy(asc(assignmentsTable.position));
  const scores = await Promise.all(
    assignments.map(async ({ id }) => {
      const attempts = await db
        .select({ status: attemptsTable.status, scorePercent: attemptsTable.scorePercent })
        .from(attemptsTable)
        .where(eq(attemptsTable.assignmentId, id));
      const submitted = attempts.filter((attempt) => attempt.status === "submitted");
      const best = submitted.reduce(
        (highest, attempt) => Math.max(highest, attempt.scorePercent ?? 0),
        0,
      );
      return { completed: submitted.length > 0, best };
    }),
  );
  const totalAssignments = scores.length;
  const completedAssignments = scores.filter((score) => score.completed).length;
  const gradePercent =
    totalAssignments === 0
      ? 0
      : Math.round(
          (scores.reduce((sum, score) => sum + score.best, 0) / totalAssignments) * 10,
        ) / 10;
  return {
    completedAssignments,
    totalAssignments,
    gradePercent,
    eligible:
      totalAssignments > 0 &&
      completedAssignments === totalAssignments &&
      gradePercent >= PASSING_GRADE,
  };
}

async function certificateForUser(ownerId: string): Promise<CertificateRow | undefined> {
  const result = await db.execute(sql`
    select serial, clerk_user_id, learner_name, course_name, grade_percent, issued_at
    from course_certificates
    where clerk_user_id = ${`${courseCode()}:${ownerId}`}
  `);
  return result.rows[0] as CertificateRow | undefined;
}

async function certificateBySerial(serial: string): Promise<CertificateRow | undefined> {
  const result = await db.execute(sql`
    select serial, clerk_user_id, learner_name, course_name, grade_percent, issued_at
    from course_certificates
    where serial = ${serial}
  `);
  return result.rows[0] as CertificateRow | undefined;
}

async function issueCertificate(
  ownerId: string,
  name: string,
  gradePercent: number,
): Promise<CertificateRow> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const serial = `ZHI-${courseCode().toUpperCase()}-${new Date().getUTCFullYear()}-${randomBytes(5)
      .toString("hex")
      .toUpperCase()}`;
    try {
      const result = await db.execute(sql`
        insert into course_certificates (
          serial, clerk_user_id, learner_name, course_name, grade_percent
        ) values (
          ${serial}, ${`${courseCode()}:${ownerId}`}, ${name}, ${course().fullTitle}, ${gradePercent}
        )
        on conflict (clerk_user_id) do nothing
        returning serial, clerk_user_id, learner_name, course_name, grade_percent, issued_at
      `);
      const inserted = result.rows[0] as CertificateRow | undefined;
      if (inserted) return inserted;
      const existing = await certificateForUser(ownerId);
      if (existing) return existing;
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  throw new Error("Unable to issue certificate");
}

async function myCertificate(req: Request, res: Response): Promise<void> {
  const ownerId = certificateOwner(req, res);

  const completion = await courseCompletion();
  let certificate = await certificateForUser(ownerId);
  if (req.method === "POST" && !certificate) {
    if (!completion.eligible) {
      res.status(403).json({ error: "Course requirements not met." });
      return;
    }
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!req.is("application/json") || !name || name.length > 100 || /[\p{Cc}]/u.test(name)) {
      res.status(400).json({ error: "Enter a valid certificate name." });
      return;
    }
    certificate = await issueCertificate(ownerId, name, completion.gradePercent);
  }
  res.json(
    GetMyCertificateResponse.parse({
      ...completion,
      certificate: certificate ? publicCertificate(certificate) : null,
    }),
  );
}

router.get("/certificates/mine", myCertificate);
router.post("/certificates/mine", myCertificate);

router.get("/certificates/:serial/pdf", async (req, res): Promise<void> => {
  const ownerId = certificateOwner(req, res);
  const serial = String(req.params.serial ?? "").trim().toUpperCase();
  const certificate = await certificateBySerial(serial);
  if (!certificate || ![ownerId, `${courseCode()}:${ownerId}`].includes(certificate.clerk_user_id)) {
    res.status(404).json({ error: "Certificate not found" });
    return;
  }

  const { default: PDFDocument } = await import("pdfkit");
  const doc = new PDFDocument({ size: "LETTER", layout: "landscape", margin: 36 });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="ZHI-${certificate.serial}.pdf"`,
  );
  doc.pipe(res);

  const width = 720;
  doc.rect(28, 28, 736, 556).lineWidth(3).stroke("#172554");
  doc.rect(38, 38, 716, 536).lineWidth(1).stroke("#94a3b8");
  const logoCandidates = [
    path.resolve(process.cwd(), "artifacts/qr-course/public/zhi-logo.png"),
    path.resolve(process.cwd(), "../qr-course/public/zhi-logo.png"),
    path.resolve(process.cwd(), "../../artifacts/qr-course/public/zhi-logo.png"),
  ];
  const logo = logoCandidates.find((candidate) => fs.existsSync(candidate));
  if (logo) doc.image(logo, 372, 58, { width: 48, height: 48 });

  doc
    .fillColor("#172554")
    .font("Times-Bold")
    .fontSize(18)
    .text("ZHI SYSTEMS", 36, 116, { width: width, align: "center" })
    .moveDown(0.6)
    .fontSize(34)
    .text("Certificate of Completion", { align: "center" })
    .moveDown(0.8)
    .fillColor("#334155")
    .font("Times-Roman")
    .fontSize(16)
    .text("This certifies that", { align: "center" })
    .moveDown(0.5)
    .fillColor("#0f172a")
    .font("Times-Bold")
    .fontSize(28)
    .text(certificate.learner_name, { align: "center" })
    .moveDown(0.6)
    .fillColor("#334155")
    .font("Times-Roman")
    .fontSize(16)
    .text("successfully completed", { align: "center" })
    .moveDown(0.5)
    .fillColor("#172554")
    .font("Times-Bold")
    .fontSize(24)
    .text(certificate.course_name, { align: "center" })
    .moveDown(0.8)
    .fillColor("#334155")
    .font("Times-Roman")
    .fontSize(13)
    .text(
      `Final grade: ${Number(certificate.grade_percent).toFixed(1)}%  •  Issued ${new Date(
        certificate.issued_at,
      ).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}`,
      { align: "center" },
    );
  doc
    .fontSize(10)
    .fillColor("#475569")
    .text(`Certificate serial number: ${certificate.serial}`, 36, 510, {
      width,
      align: "center",
    })
    .text(`Verification path: /certificate/${certificate.serial}`, {
      width,
      align: "center",
    })
    .text("Questions: contact@zhisystems.ai", { width, align: "center" });
  doc.end();
});

router.get("/certificates/:serial", async (req, res): Promise<void> => {
  const serial = String(req.params.serial ?? "").trim().toUpperCase();
  if (!/^ZHI-(?:SMA[1-9]\d*|BTP)-\d{4}-[A-F0-9]{10}$/.test(serial)) {
    res.status(404).json({ error: "Certificate not found" });
    return;
  }
  const certificate = await certificateBySerial(serial);
  if (!certificate) {
    res.status(404).json({ error: "Certificate not found" });
    return;
  }
  res.json(VerifyCertificateResponse.parse(publicCertificate(certificate)));
});

export default router;
