import { Router, type IRouter, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import {
  createCheckoutSession,
  createPortalSession,
  retrieveCheckoutSession,
  retrievePrice,
  retrieveSubscription,
  StripeConnectorError,
  type StripeCheckoutSession,
  type StripeSubscription,
} from "../lib/stripeClient";

const router: IRouter = Router();
const PAID_STATUSES = new Set(["active", "trialing"]);

function configuredPriceId(): string {
  const priceId = process.env.STRIPE_PRICE_ID;
  if (!priceId) {
    throw new StripeConnectorError(503, "Stripe price is not configured");
  }
  return priceId;
}

type EntitlementRow = {
  status?: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  updated_at?: Date | string;
};

function userId(req: Request): string | null {
  const auth = getAuth(req);
  const id = auth?.sessionClaims?.userId || auth?.userId;
  return id ? String(id) : null;
}

function requireUser(req: Request, res: Response): string | null {
  const id = userId(req);
  if (!id) res.status(401).json({ error: "Unauthorized" });
  return id;
}

function applicationBaseUrl(req: Request): string {
  const forwardedProtocol = req.header("x-forwarded-proto")?.split(",")[0]?.trim();
  const origin = `${forwardedProtocol || req.protocol}://${req.get("host")}`;
  const referer = req.header("referer");
  if (!referer) return origin;
  try {
    const url = new URL(referer);
    const marker = "/checkout";
    const markerIndex = url.pathname.indexOf(marker);
    const basePath = markerIndex >= 0 ? url.pathname.slice(0, markerIndex) : "";
    return `${origin}${basePath.replace(/\/$/, "")}`;
  } catch {
    return origin;
  }
}

async function storedEntitlement(clerkUserId: string): Promise<EntitlementRow | undefined> {
  const result = await db.execute(sql`
    select status, stripe_customer_id, stripe_subscription_id, updated_at
    from entitlements where clerk_user_id = ${clerkUserId}
  `);
  return result.rows[0] as EntitlementRow | undefined;
}

async function saveEntitlement(
  clerkUserId: string,
  customerId: string,
  subscription: StripeSubscription,
): Promise<void> {
  await db.execute(sql`
    insert into entitlements (
      clerk_user_id, stripe_customer_id, stripe_subscription_id, status, updated_at
    )
    values (
      ${clerkUserId}, ${customerId}, ${subscription.id}, ${subscription.status}, now()
    )
    on conflict (clerk_user_id) do update set
      stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      status = excluded.status,
      updated_at = now()
  `);
}

async function subscriptionFromSession(
  session: StripeCheckoutSession,
): Promise<StripeSubscription | null> {
  if (!session.subscription) return null;
  if (typeof session.subscription === "string") {
    return retrieveSubscription(session.subscription);
  }
  return session.subscription;
}

async function reconcileEntitlement(
  clerkUserId: string,
  sessionId?: string,
): Promise<EntitlementRow | undefined> {
  if (sessionId) {
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      throw new StripeConnectorError(400, "Invalid checkout session");
    }
    const session = await retrieveCheckoutSession(sessionId);
    if (session.client_reference_id !== clerkUserId) {
      throw new StripeConnectorError(403, "Checkout session belongs to another user");
    }
    const subscription = await subscriptionFromSession(session);
    if (session.customer && subscription) {
      await saveEntitlement(clerkUserId, session.customer, subscription);
    }
    return storedEntitlement(clerkUserId);
  }

  const current = await storedEntitlement(clerkUserId);
  if (!current?.stripe_subscription_id) return current;
  const subscription = await retrieveSubscription(current.stripe_subscription_id);
  const customerId = subscription.customer || current.stripe_customer_id;
  if (customerId) await saveEntitlement(clerkUserId, customerId, subscription);
  return storedEntitlement(clerkUserId);
}

function handleStripeFailure(req: Request, res: Response, error: unknown): void {
  const status =
    error instanceof StripeConnectorError && error.status >= 400 && error.status < 500
      ? error.status
      : 503;
  req.log.error(
    {
      err: error,
      stripeStatus: error instanceof StripeConnectorError ? error.status : undefined,
    },
    "Stripe operation failed",
  );
  res.status(status).json({
    error:
      status === 503
        ? "Live Stripe billing is temporarily unavailable"
        : error instanceof Error
          ? error.message
          : "Stripe operation failed",
  });
}

router.get("/billing/status", async (req, res): Promise<void> => {
  const clerkUserId = requireUser(req, res);
  if (!clerkUserId) return;
  try {
    const row = await reconcileEntitlement(clerkUserId);
    res.json({ entitlement: row ?? { status: "inactive" } });
  } catch (error) {
    handleStripeFailure(req, res, error);
  }
});

router.post("/billing/reconcile", async (req, res): Promise<void> => {
  const clerkUserId = requireUser(req, res);
  if (!clerkUserId) return;
  try {
    const sessionId =
      typeof req.query.session_id === "string" ? req.query.session_id : undefined;
    const row = await reconcileEntitlement(clerkUserId, sessionId);
    res.json({ status: String(row?.status ?? "inactive") });
  } catch (error) {
    handleStripeFailure(req, res, error);
  }
});

router.post("/billing/checkout", async (req, res): Promise<void> => {
  const clerkUserId = requireUser(req, res);
  if (!clerkUserId) return;
  try {
    const priceId = configuredPriceId();
    const price = await retrievePrice(priceId);
    if (!price.active || !price.recurring || !price.livemode) {
      throw new StripeConnectorError(
        503,
        "Configured price is not an active live subscription price",
      );
    }
    const current = await storedEntitlement(clerkUserId);
    if (PAID_STATUSES.has(String(current?.status))) {
      res.status(409).json({ error: "Subscription is already active" });
      return;
    }
    const baseUrl = applicationBaseUrl(req);
    const session = await createCheckoutSession({
      priceId,
      clerkUserId,
      customerId: current?.stripe_customer_id ?? undefined,
      successUrl: `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${baseUrl}/checkout/cancel`,
    });
    if (!session.url) {
      throw new StripeConnectorError(503, "Stripe did not return a checkout URL");
    }
    res.json({ url: session.url });
  } catch (error) {
    handleStripeFailure(req, res, error);
  }
});

router.post("/billing/portal", async (req, res): Promise<void> => {
  const clerkUserId = requireUser(req, res);
  if (!clerkUserId) return;
  try {
    const current = await reconcileEntitlement(clerkUserId);
    if (!current?.stripe_customer_id) {
      res.status(404).json({ error: "No Stripe customer is linked to this account" });
      return;
    }
    const session = await createPortalSession(
      current.stripe_customer_id,
      `${applicationBaseUrl(req)}/dashboard`,
    );
    res.json({ url: session.url });
  } catch (error) {
    handleStripeFailure(req, res, error);
  }
});

export default router;