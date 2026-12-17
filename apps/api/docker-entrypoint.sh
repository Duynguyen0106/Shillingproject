#!/usr/bin/env sh
set -eu

# Always run from apps/api (script lives next to package.json + prisma/)
cd "$(dirname "$0")"

echo "Ensuring Prisma client is generated…"
npx prisma generate --schema=./prisma/schema.prisma

echo "Running database migrations…"
npx prisma migrate deploy --schema=./prisma/schema.prisma

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "Seeding database…"
  # Don't block boot if seed is idempotent-fail or already applied
  npx tsx prisma/seed.ts || echo "Seed exited non-zero; continuing startup."
fi

echo "Starting API on port ${PORT:-4000}…"
exec node dist/main.js
