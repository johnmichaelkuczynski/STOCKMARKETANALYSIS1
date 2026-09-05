import { ReplitConnectors } from "@replit/connectors-sdk";

const connectors = new ReplitConnectors();

type StripeErrorPayload = {
  error?: {
    message?: string;
    type?: string;
  };
};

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

async function parseStripeResponse<T>(response: Response): Promise<T> {
  const raw = await response.text();
  let data: T & StripeErrorPayload;
  try {
    data = JSON.parse(raw) as T & StripeErrorPayload;
  } catch {
    throw new StripeConnectorError(response.status, "Stripe returned an unreadable response");
  }
  if (!response.ok) {
    throw new StripeConnectorError(
      response.status,
      data.error?.message ?? `Stripe request failed with status ${response.status}`,
    );
  }
  return data;
}

async function stripeGet<T>(
  path: string,
  query?: Array<[string, string]>,
): Promise<T> {
  const search = new URLSearchParams(query);
  const suffix = search.size ? `?${search.toString()}` : "";
  const response = await connectors.proxy("stripe", `${path}${suffix}`);
  return parseStripeResponse<T>(response);
}

async function stripePost<T>(
  path: string,
  fields: Array<[string, string]>,
): Promise<T> {
  const response = await connectors.proxy("stripe", path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
  return parseStripeResponse<T>(response);
}

export function retrievePrice(priceId: string): Promise<StripePrice> {
  return stripeGet<StripePrice>(`/v1/prices/${encodeURIComponent(priceId)}`);
}

export function createCheckoutSession(input: {
  priceId: string;
  clerkUserId: string;
  successUrl: string;
  cancelUrl: string;
  customerId?: string;
}): Promise<StripeCheckoutSession> {
  const fields: Array<[string, string]> = [
    ["mode", "subscription"],
    ["line_items[0][price]", input.priceId],
    ["line_items[0][quantity]", "1"],
    ["success_url", input.successUrl],
    ["cancel_url", input.cancelUrl],
    ["client_reference_id", input.clerkUserId],
    ["metadata[clerkUserId]", input.clerkUserId],
    ["subscription_data[metadata][clerkUserId]", input.clerkUserId],
  ];
  if (input.customerId) fields.push(["customer", input.customerId]);
  return stripePost<StripeCheckoutSession>("/v1/checkout/sessions", fields);
}

export function createPortalSession(
  customerId: string,
  returnUrl: string,
): Promise<StripePortalSession> {
  return stripePost<StripePortalSession>("/v1/billing_portal/sessions", [
    ["customer", customerId],
    ["return_url", returnUrl],
  ]);
}

export function retrieveCheckoutSession(
  sessionId: string,
): Promise<StripeCheckoutSession> {
  return stripeGet<StripeCheckoutSession>(
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    [["expand[]", "subscription"]],
  );
}

export function retrieveSubscription(
  subscriptionId: string,
): Promise<StripeSubscription> {
  return stripeGet<StripeSubscription>(
    `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
  );
}