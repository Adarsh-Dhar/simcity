#!/usr/bin/env bash
# Regenerates the -linux snapshots of e2e/visual-fullcity.spec.ts inside the Playwright Docker
# image that matches the repo's @playwright/test version. Needs a running Docker daemon.
#
# Database: the spec needs PostgreSQL (e2e/db.ts), so a postgres:16-alpine container is started on
# a private Docker network and handed to scripts/e2e-server.mjs through E2E_DATABASE_URL.
# Dependencies are installed into container-only volumes so the host's darwin node_modules and
# .next are never touched.
#
# Usage: pnpm e2e:visual:linux [extra playwright args]   (default grep: "new screen")
set -euo pipefail
cd "$(dirname "$0")/.."

PW_VERSION="$(node -p "require('@playwright/test/package.json').version")"
IMAGE="mcr.microsoft.com/playwright:v${PW_VERSION}-jammy"
SUFFIX="$$"
NET="simcity-e2e-net-${SUFFIX}"
PG="simcity-e2e-pg-${SUFFIX}"

cleanup() {
  docker rm -f "$PG" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$NET" >/dev/null
docker run -d --name "$PG" --network "$NET" \
  -e POSTGRES_PASSWORD=e2e -e POSTGRES_USER=e2e -e POSTGRES_DB=e2e \
  postgres:16-alpine >/dev/null

# Wait for Postgres to accept connections.
for _ in $(seq 1 30); do
  docker exec "$PG" pg_isready -U e2e -d e2e >/dev/null 2>&1 && break
  sleep 1
done

if [ "$#" -eq 0 ]; then set -- --grep "new screen"; fi

docker run --rm --ipc=host --network "$NET" \
  -v "$PWD":/work -w /work \
  -v simcity-e2e-node-modules:/work/node_modules \
  -v simcity-e2e-next:/work/.next \
  -e PNPM_SPEC="$(node -p "require('./package.json').packageManager")" \
  -e CI= -e E2E_DATABASE_URL="postgres://e2e:e2e@${PG}:5432/e2e" \
  "$IMAGE" bash -lc '
    set -e
    npm install -g "$PNPM_SPEC"
    pnpm install --frozen-lockfile
    pnpm exec playwright test e2e/visual-fullcity.spec.ts --update-snapshots "$@"
  ' bash "$@"
