import type Stripe from "stripe";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import {
  constructWebhookEvent,
  retrieveSubscription,
  type StripeSubscription,
} from "./stripeClient";

type WebhookResult = {
  eventId: string;
  eventType: string;
  handled: boolean;
};

async function saveSubscription(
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

async function recordHandledEvent(eventId: string): Promise<void> {
  await db.execute(sql`
    insert into stripe_events (event_id, processed_at)
    values (${eventId}, now())
    on conflict (event_id) do nothing
  `);
}

function objectId(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

async function handleCheckoutSession(
  session: Stripe.Checkout.Session,
): Promise<boolean> {
  const clerkUserId =
    session.client_reference_id || session.metadata?.clerkUserId;
  const subscriptionId = objectId(session.subscription);
  const customerId = objectId(session.customer);
  if (!clerkUserId || !subscriptionId || !customerId) return false;
  const subscription = await retrieveSubscription(subscriptionId);
  await saveSubscription(clerkUserId, customerId, subscription);
  return true;
}

async function handleSubscription(
  rawSubscription: Stripe.Subscription,
): Promise<boolean> {
  const clerkUserId = rawSubscription.metadata.clerkUserId;
  const customerId = objectId(rawSubscription.customer);
  if (!clerkUserId || !customerId) return false;
  await saveSubscription(clerkUserId, customerId, {
    id: rawSubscription.id,
    customer: customerId,
    status: rawSubscription.status,
    metadata: rawSubscription.metadata,
  });
  return true;
}

export async function processStripeWebhook(
  payload: Buffer,
  signature: string,
): Promise<WebhookResult> {
  const event = constructWebhookEvent(payload, signature);
  let handled = false;

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      handled = await handleCheckoutSession(
        event.data.object as Stripe.Checkout.Session,
      );
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      handled = await handleSubscription(
        event.data.object as Stripe.Subscription,
      );
      break;
    default:
      break;
  }

  if (handled) await recordHandledEvent(event.id);
  return { eventId: event.id, eventType: event.type, handled };
}