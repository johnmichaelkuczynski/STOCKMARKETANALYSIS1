import app from "./app";
import { databaseConnectionSource } from "@workspace/db";
import { logger } from "./lib/logger";
import { seedIfEmpty, seedReasoningPrimersIfMissing } from "./lib/seed";
import { seedDiagnosticsIfEmpty } from "./lib/seedDiagnostics";
import { storage } from "./storage";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function start(): Promise<void> {
  try {
    logger.info(
      { databaseConnectionSource },
      "Initializing database connection",
    );
    // Database objects required by assignment routes must exist before this
    // process accepts requests, not concurrently with the first attempt.
    await storage.ensureCurrentSchemaCompatibility();
    await storage.ensureUniqueVisitorsTable();
    await storage.ensureAssignmentQuestionTables();
    await seedIfEmpty();
    await seedReasoningPrimersIfMissing();
    await seedDiagnosticsIfEmpty();
  } catch (err) {
    logger.error({ err }, "Database provisioning or seed failed");
    process.exit(1);
  }

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");
  });
}

void start();
