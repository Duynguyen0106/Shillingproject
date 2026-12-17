# Architecture

- `apps/api`: TypeScript API service with Prisma + Postgres. Mission tasks are dealt from `src/playbook.ts`. Live mentions come from a curated top-100 `GlobalKol` poll (`src/globalKolFeed.ts` + `src/xfeed.ts`), fan into community `FeedPost` rows via `src/feed.ts`, and push to open apps over SSE in `src/livefeed.ts`. Members can also share arbitrary X status URLs. Free X “radar” monitors (TwittrAPI / Weir) POST signed webhooks to `/webhooks/*`; `src/xradar.ts` verifies HMAC, matches `KolWatch` / `GlobalKol`, and reuses `ingestNormalizedPost`.
- `apps/web`: Next.js app for raid feed, mission board, mission detail, leaderboard, and admin pages.
- `packages/scoring-engine`: scoring formula utility.
- `infra/docker-compose.yml`: Postgres + Redis.
