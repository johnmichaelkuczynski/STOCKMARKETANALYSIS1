---
name: Stripe account source
description: Why course billing uses direct Stripe secrets instead of the attached Replit Stripe connector.
---

Use the matching `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, and
`STRIPE_WEBHOOK_SECRET` for course billing. Do not switch server calls back to the
attached Replit Stripe connector without first proving it represents the same
merchant account.

**Why:** The connector resolved to a different, empty Stripe account with charges
and payouts disabled. The direct key set resolved to the completed live merchant
account and its active recurring course price.

**How to apply:** Validate account readiness and price ownership together before
checkout changes. The live course webhook endpoint is the app's
`/api/stripe/webhook` route and must receive checkout-completed plus subscription
create/update/delete events.