# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/scoring-engine/package.json packages/scoring-engine/
COPY packages/types/package.json packages/types/
COPY packages/sdk/package.json packages/sdk/
COPY packages/ui/package.json packages/ui/
RUN npm ci --legacy-peer-deps

FROM deps AS build
COPY . .
RUN npm run prisma:generate -w @shillops/api
RUN npm run build -w @shillops/scoring-engine
RUN npm run build -w @shillops/api

FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app

# Copy node_modules from build (includes prisma generate output), not deps
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/docker-entrypoint.sh ./apps/api/docker-entrypoint.sh
# Weekly Top 100 seed JSON — required at runtime by ensureGlobalKolsSeeded
COPY --from=build /app/apps/api/data ./apps/api/data

WORKDIR /app/apps/api
RUN chmod +x docker-entrypoint.sh

EXPOSE 4000
ENTRYPOINT ["./docker-entrypoint.sh"]
