import Stripe from "stripe";

export type StripePrice = {
  id: string;
  active: boolean;
  livemode: boolean;
  recurring: object | null;
};

export type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  metadata?: Record<string, string>;
};

export type StripeCheckoutSession = {
  id: string;
  url: string | null;
  customer: string | null;
  client_reference_id: string | null;
  payment_status: string;
  subscription: string | StripeSubscription | null;
};

export type StripePortalSession = {
  url: string;
};

export class StripeConnectorError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "StripeConnectorError";
  }
}

let stripeClient: Stripe | undefined;

export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new StripeConnectorError(503, "Stripe secret key is not configured");
  }
  stripeClient ??= new Stripe(secretKey, {
    maxNetworkRetries: 2,
    timeout: 30_000,
  });
  return stripeClient;
}

function customerId(
  customer: string | Stripe.Customer | Stripe.DeletedCustomer | null,
): string | null {
  if (!customer) return null;
  return typeof customer === "string" ? customer : customer.id;
}

function normalizedSubscription(
  subscription: Stripe.Subscription,
): StripeSubscription {
  const customer = customerId(subscription.customer);
  if (!customer) {
    throw new StripeConnectorError(
      503,
      "Stripe subscription does not identify a customer",
    );
  }
  return {
    id: subscription.id,
    customer,
    status: subscription.status,
    metadata: subscription.metadata,
  };
}

function normalizedCheckoutSession(
  session: Stripe.Checkout.Session,
): StripeCheckoutSession {
  return {
    id: session.id,
    url: session.url,
    customer: customerId(session.customer),
    client_reference_id: session.client_reference_id,
    payment_status: session.payment_status,
    subscription:
      typeof session.subscription === "object" && session.subscription
        ? normalizedSubscription(session.subscription)
        : session.subscription,
  };
}

export async function retrievePrice(priceId: string): Promise<StripePrice> {
  const price = await getStripeClient().prices.retrieve(priceId);
  return {
    id: price.id,
    active: price.active,
    livemode: price.livemode,
    recurring: price.recurring,
  };
}

export async function createCheckoutSession(input: {
  priceId: string;
  clerkUserId: string;
  successUrl: string;
  cancelUrl: string;
  customerId?: string;
}): Promise<StripeCheckoutSession> {
  const session = await getStripeClient().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: input.priceId, quantity: 1 }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    client_reference_id: input.clerkUserId,
    metadata: { clerkUserId: input.clerkUserId },
    subscription_data: {
      metadata: { clerkUserId: input.clerkUserId },
    },
    ...(input.customerId ? { customer: input.customerId } : {}),
  });
  return normalizedCheckoutSession(session);
}

export async function createPortalSession(
  customerIdValue: string,
  returnUrl: string,
): Promise<StripePortalSession> {
  const session = await getStripeClient().billingPortal.sessions.create({
    customer: customerIdValue,
    return_url: returnUrl,
  });
  return { url: session.url };
}

export async function retrieveCheckoutSession(
  sessionId: string,
): Promise<StripeCheckoutSession> {
  const session = await getStripeClient().checkout.sessions.retrieve(sessionId, {
    expand: ["subscription"],
  });
  return normalizedCheckoutSession(session);
}

export async function retrieveSubscription(
  subscriptionId: string,
): Promise<StripeSubscription> {
  const subscription =
    await getStripeClient().subscriptions.retrieve(subscriptionId);
  return normalizedSubscription(subscription);
}

export function constructWebhookEvent(
  payload: Buffer,
  signature: string,
): Stripe.Event {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new StripeConnectorError(
      503,
      "Stripe webhook secret is not configured",
    );
  }
  return getStripeClient().webhooks.constructEvent(
    payload,
    signature,
    webhookSecret,
  );
}