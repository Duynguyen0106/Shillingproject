# API (Phase 1)

## Auth / User
- POST `/auth/siwe/start` `{ wallet }` → nonce + SIWE message bound to that address
- POST `/auth/siwe/verify` `{ message, signature }` → recovers address, returns session token
- GET `/me` with `Authorization: Bearer <token>` or `?wallet=` — includes points, rank, claims, submissions, personal tracked links, `shills` (this wallet’s coin shill history), `nextPlay` (the next unsubmitted task on a claimed active mission, shuffled per wallet) for `?communityId=`, and `focus` (the live focus raid plus scored-reply / live-raider counts)

## Community
- GET `/tokens/lookup?q=` or `?chain=&address=&wallet=` — DexScreener lookup (price, FDV, 24h change, txns), trust signals, paid/CTO proof, other-chain listings, the community bound to that contract, the CTO lead seat, and the live `focus` raid when one is locked
- GET `/tokens/intel?chain=&address=` — coin hub intel: top holders (Solana RPC/Helius; EVM via Etherscan V2 / Blockscout / Ethplorer), explorer holders URL, optional Bubblemaps link, watched KOLs + holder-tier members, recent X mentions of ticker/CA (stored feed + live search when `TWITTERAPI_IO_KEY` / `X_BEARER_TOKEN` is set)
- POST `/communities/from-token` `{ chainId, contractAddress, wallet? }` — first wallet binds the only community for that mint and becomes lead
- POST `/communities`
- GET `/communities/:id` — includes `lead` (`vacant`, `reason`, wallet, remaining inactivity window) and `focus` (locked tweet, `remainingMs`, `provedCount`, `liveProvedCount`, `liveRaiderCount`, `raiderCount`; pass `?wallet=` for `youShilled` / `youProved`)
- POST `/communities/:id/join`
- POST `/communities/:id/lead/resign` — current lead steps down; community stays on the mint
- POST `/communities/:id/x-community` `{ url, wallet? }` — active CTO lead binds an `x.com/i/communities/{id}` URL to this mint (unique). Shown on the token hub. Does not replace DexScreener contract identity.

## Raid feed
- Background poll (`FEED_POLL_MS`, default 120s) pulls timelines for a curated **top 100** `GlobalKol` list once (not per community). New posts land in `GlobalKolPost`; ticker/CA matches fan into community feeds as `MENTION` and can open raids / alerts.
- GET `/communities/:id/feed` — community feed = top-100 mentions + member-shared posts (+ legacy rows). Query: `handle` (one KOL), `q` (search handle/name), `kind=KOL_POST|MENTION`, `minFollowers`, `minEngagement` (likes+replies+reposts+quotes), `sort=new|hot`, `since` (ISO time; only posts ingested after that), `wallet` (marks posts this member already shilled). Each post includes `youShilled`, `youShillCount`, `youProved`, `provedCount`, `raiderCount`, `shillCount`, and optional `sharedByWallet`. `focus` includes `youShilled` / `youProved`, `remainingMs`, `provedCount`, `liveProvedCount`, `liveRaiderCount`, and `raiderCount` for the locked tweet. `shillHistory` is the coin’s recent shill log.
- GET `/global-kols` — read-only curated top-100 handles (DB-backed; edit `apps/api/data/top-crypto-kols.json` + reseed to change).
- POST `/communities/:id/feed/:postId/shill` `{ wallet?, reshill? }` — first shill claims the raid and opens the X URL. If the member already shilled, returns `{ alreadyShilled: true }` without opening a duplicate; pass `reshill: true` to record another hit on the same post.
- POST `/communities/:id/feed/:postId/proof` `{ wallet?, proofUrl, proofText? }` — after a shill, paste YOUR reply/quote status URL on the raid itself. Rejects the KOL tweet URL. 403 if you have not shilled that post; 409 `{ alreadyProved: true }` if you already scored a raid-reply on it. Success returns `pointsAwarded`, `provedCount`, and `liveProvedCount`.
- GET `/communities/:id/feed/live` — Server-Sent Events. `hello` on connect, `post` when a top-100 mention or shared post is ingested, `shill` when someone claims a tweet, `focus` when the room locks onto one tweet, `proof` when a raid-reply is scored (`postId`, `provedCount`, `liveProvedCount`, `raider`). Payload has the post plus KOL avatar/followers/name so the app can popup without reload.
- POST `/communities/:id/kols` `{ handle, wallet? }` — CTO lead bookmarks an X handle for feed filters (not live-polled)
- DELETE `/communities/:id/kols/:handle` — CTO lead removes a bookmark
- POST `/communities/:id/feed/refresh` — joined member merges recent matching `GlobalKolPost` rows into this community feed (DB-only; no per-community X fan-out). Mentions can still notify Telegram/Discord and open a raid.
- POST `/communities/:id/feed/posts` `{ url, text?, authorHandle?, kind? }` — **joined member** shares an X status URL into the feed (optional one-shot hydrate when an X provider is configured). Sets `sharedByWallet`.

## X radar webhooks (free monitors → live raid feed)
Point TwittrAPI or Weir at these HTTPS URLs. Each delivery is HMAC-verified, matched to `KolWatch` handles, then **active `GlobalKol` handles**, or `?communityId=`, then ingested via the same path as feed refresh (SSE `post` events). Replies/retweets are skipped unless `?includeReplies=true` / `?includeRetweets=true`.
- POST `/webhooks/twittrapi` — TwittrAPI account monitor. Requires `TWITTRAPI_WEBHOOK_SECRET` (`whsec_…`). Header `X-TwittrAPI-Signature: t=<unix>,v1=<hex>` over `<t>.<raw body>`. Test events (`event: test`) return 204.
- POST `/webhooks/weir` — Weir monitor webhooks. Requires `WEIR_WEBHOOK_SECRET`. Headers `weir-signature`, `weir-timestamp`, `weir-event-id` (HMAC over `{timestamp}.{eventId}.{rawBody}`). Accepts `monitor.result.created` batches; Reddit items are ignored; X posts are ingested. `webhook.test` returns 204.
- POST `/webhooks/x-radar` — generic signed relay for custom workers. Requires `X_RADAR_WEBHOOK_SECRET`. Accepts Twittr-style signature, Weir headers, or hex/`sha256=` HMAC of the raw body (`X-Radar-Signature`). Body: TwittrAPI shape, Weir batch, or `{ url, text, authorHandle }`.

## Signals / Missions
- POST `/signals/ingest` `{ communityId? , chainId?, contractAddress?, q?, type, severity, sourceRef?, metadata? }` — if a mint is provided, the signal is routed to the community uniquely bound to that contract; ticker search is rejected; 404 if the mint is unbound. The mission is dealt from the playbook: standing plays always, plus a quote overlay for KOL/mention/whale/volume signals (max 5 tasks). Pass the post to raid as `metadata.targetUrl` (or a URL `sourceRef`); the app does not scrape X to find it.
- GET `/communities/:id/signals`
- POST `/signals/:id/create-mission`
- GET `/communities/:id/missions?status=active` — expires stale missions (HIGH 2h, MEDIUM 6h, LOW 24h) then lists. If the active board is empty, auto-creates a LOW daily pulse for that UTC day so raiders are not sent to admin ingest.
- GET `/communities/:id/activity` — recent claims, proofs, and CTA click rewards
- GET `/missions/:id` — includes `warRoom` (pin, check-ins, claims/proofs/clicks), `nextPlay` when `?wallet=` or a Bearer session is present, `raidTarget` (the ingested post URL, if any), and `focus` when a live focus raid is locked on this community. Pins and check-ins lock when the mission expires.
- POST `/missions/:id/claim` `{ wallet? }` — SIWE Bearer token overrides body wallet; issues a personal tracked CTA; also checks the raider in; 409 if expired/completed
- POST `/missions/:id/pin` `{ body, wallet? }` — active CTO lead pins the one-line talk track (max 280). Not a chat.
- POST `/missions/:id/check-in` `{ wallet? }` — joined member taps I'm in for this raid only
- POST `/missions/:id/complete` — requires a connected wallet; 409 if expired/completed

## Submissions / Scoring
- POST `/tasks/:id/submissions` `{ wallet?, proofUrl, proofText?, engagementValue? }` — Bearer token wallet wins over body; requires a mission claim first. The bonus “Post in the linked X Community” task requires a proof URL from that Community; reply/KOL tasks still accept any x.com status URL except the raid-target tweet itself. Feed-native raid proof lives on `POST /communities/:id/feed/:postId/proof`.
- POST `/submissions/:id/verify`
- GET `/communities/:id/leaderboard`

## Attribution
- POST `/links`
- GET `/r/:code` (redirect + click logging; unique contributor CTA clicks award points)
- GET `/communities/:id/attribution` — click counts, optional `wallet` when the link is a contributor CTA

## Notifications
- POST `/notifications/telegram/test`
- POST `/notifications/discord/test`
- GET `/notifications` (in-app alert log; `delivered` is false when webhook URLs are unset)

Invalid payloads return `400` with `{ error: "Validation failed", details: [...] }`.
