import type { Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { retrieveSubscription } from "./stripeClient";

export const ANON_USAGE_LIMIT = 5;
export const SIGNED_IN_USAGE_LIMIT = 10;
export type MeteredAction =
  | "lecture_open"
  | "tutor_message"
  | "practice_start"
  | "practice_answer"
  | "problem_grade"
  | "graded_assignment_start";

declare global {
  namespace Express {
    interface Request {
      usageSubject?: string;
      clerkUserId?: string;
    }
  }
}

function requestKey(req: Request, action: MeteredAction): string {
  const supplied = req.header("idempotency-key");
  if (supplied && /^[A-Za-z0-9_-]{8,128}$/.test(supplied)) {
    return `${req.usageSubject}:${action}:${supplied}`;
  }
  if (req.method === "GET") {
    return `${req.usageSubject}:${action}:${req.originalUrl.split("?")[0]}`;
  }
  // Explicit keys make network retries exactly-once. Existing clients that do
  // not send a key still have each intentional request counted as an action.
  // (A server cannot distinguish an intentional duplicate from a retry without
  // a client operation id.)
  return `${req.usageSubject}:${action}:${randomUUID()}`;
}

export function identifyUsage(req: Request, res: Response, next: NextFunction): void {
  const auth = getAuth(req);
  const userId = auth?.sessionClaims?.userId || auth?.userId;
  if (userId) {
    req.clerkUserId = String(userId);
    req.usageSubject = `user:${String(userId)}`;
    next();
    return;
  }
  let visitor = req.cookies?.course_anon_id as string | undefined;
  if (!visitor || !/^[0-9a-f-]{36}$/i.test(visitor)) {
    visitor = randomUUID();
    res.cookie("course_anon_id", visitor, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 365,
    });
  }
  req.usageSubject = `anon:${visitor}`;
  next();
}

async function verifiedEntitlementStatus(clerkUserId: string): Promise<string> {
  const result = await db.execute(sql`
    select status, stripe_subscription_id
    from entitlements
    where clerk_user_id = ${clerkUserId}
  `);
  const row = result.rows[0] as
    | { status?: string; stripe_subscription_id?: string | null }
    | undefined;
  const storedStatus = String(row?.status ?? "");
  if (
    (storedStatus !== "active" && storedStatus !== "trialing") ||
    !row?.stripe_subscription_id
  ) {
    return storedStatus;
  }
  try {
    const subscription = await retrieveSubscription(row.stripe_subscription_id);
    await db.execute(sql`
      update entitlements
      set status = ${subscription.status}, updated_at = now()
      where clerk_user_id = ${clerkUserId}
    `);
    return subscription.status;
  } catch {
    return "unverified";
  }
}

export async function reserveUsage(req: Request, action: MeteredAction): Promise<"allowed" | "login_required" | "payment_required"> {
  const subject = req.usageSubject!;
  const signedIn = Boolean(req.clerkUserId);
  const key = requestKey(req, action);
  const entitlementStatus =
    signedIn && req.clerkUserId
      ? await verifiedEntitlementStatus(req.clerkUserId)
      : "";
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into usage_identities (subject, kind) values (${subject}, ${signedIn ? "user" : "anon"})
      on conflict (subject) do nothing
    `);
    // Serialize allowance decisions per identity; otherwise two concurrent
    // requests could both observe the same remaining action.
    await tx.execute(sql`
      select subject from usage_identities where subject = ${subject} for update
    `);
    if (entitlementStatus === "active" || entitlementStatus === "trialing") {
      return "allowed";
    }

    const inserted = await tx.execute(sql`
      insert into usage_events (subject, action, request_key)
      values (${subject}, ${action}, ${key})
      on conflict (request_key) do nothing
      returning id
    `);
    if (inserted.rows.length === 0) return "allowed";
    const count = await tx.execute(sql`
      select count(*)::int as count from usage_events where subject = ${subject}
    `);
    const used = Number((count.rows[0] as { count?: number } | undefined)?.count ?? 0);
    const limit = signedIn ? SIGNED_IN_USAGE_LIMIT : ANON_USAGE_LIMIT;
    if (used <= limit) return "allowed";
    await tx.execute(sql`delete from usage_events where request_key = ${key}`);
    return signedIn ? "payment_required" : "login_required";
  });
}

export function metered(action: MeteredAction) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const outcome = await reserveUsage(req, action);
    if (outcome !== "allowed") {
      res
        .status(outcome === "login_required" ? 401 : 402)
        .json({ error: outcome, code: outcome });
      return;
    }
    next();
  };
}