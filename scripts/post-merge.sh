#!/bin/bash
set -e
pnpm install --frozen-lockfile

# Database compatibility changes are provisioned idempotently by the API at
# startup. Drizzle push is interactive for existing Neon schemas and must not
# run in post-merge setup, where stdin is closed.
