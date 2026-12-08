#!/usr/bin/env bash
# Local two-city testing against the Mayor's World shared service.
#
# Reddit playtest fetches are domain-allowlisted, so the shared service is
# unreachable from Devvit infra until its domain is approved. This script runs
# two local dev servers instead; each is its own "city" (own account, own
# memory Redis, own DEV_SUBREDDIT_* identity) and both register with the same
# mayors-world-api, so they can trade with each other.
#
#   pnpm dev:two-cities
#
# City A: http://localhost:3100  (account dev-mayor-a, subreddit t5_localcitya)
# City B: http://localhost:3101  (account dev-mayor-b, subreddit t5_localcityb)
#
# Shared config comes from .env.local: MAYORS_WORLD_API_URL, MAYORS_WORLD_SECRET.
set -euo pipefail
cd "$(dirname "$0")/.."

set -a
# shellcheck disable=SC1091
source .env.local
set +a

: "${MAYORS_WORLD_API_URL:?set MAYORS_WORLD_API_URL in .env.local}"
: "${MAYORS_WORLD_SECRET:?set MAYORS_WORLD_SECRET in .env.local}"

pnpm build:server-dev

DEV_ACCOUNT_ID=dev-mayor-a \
DEV_SUBREDDIT_ID=t5_localcitya \
DEV_SUBREDDIT_NAME=local_city_a \
DEV_GLOBAL_RANK=proven \
  pnpm exec vite --port 3100 --strictPort --bypass-lock &
A=$!

DEV_ACCOUNT_ID=dev-mayor-b \
DEV_SUBREDDIT_ID=t5_localcityb \
DEV_SUBREDDIT_NAME=local_city_b \
DEV_GLOBAL_RANK=proven \
  pnpm exec vite --port 3101 --strictPort --bypass-lock &
B=$!

cleanup() { kill "$A" "$B" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "city A: http://localhost:3100"
echo "city B: http://localhost:3101"
wait
