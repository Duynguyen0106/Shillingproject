# Deploy ShillOps on Render

Step-by-step guide for the included `render.yaml` blueprint.

## What gets created

| Resource | Name | Purpose |
| --- | --- | --- |
| PostgreSQL | `shillops-db` | App database (migrations run on API boot) |
| Web service | `shillops-api` | Express API (`/health`, missions, wallet auth) |
| Web service | `shillops-web` | Next.js frontend |

URLs are wired automatically:
- API `APP_URL` → web service public URL (CORS)
- Web `NEXT_PUBLIC_API_BASE` → API public URL
- Web `NEXT_PUBLIC_APP_URL` → web public URL

## 1. Create the Blueprint

1. Open [Render Dashboard](https://dashboard.render.com)
2. Click **New +** → **Blueprint**
3. Connect GitHub repo **`Duynguyen0106/Shillingproject`**
4. Select branch **`cursor/deploy-47ce`** (or `main` after merge)
5. Render reads `render.yaml` and shows 3 resources — click **Apply**

First deploy takes ~10–15 minutes (Docker builds for API + web).

## 2. Set WalletConnect (required for wallet sign-in)

During Blueprint creation, Render prompts for `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (`sync: false`).

If you skipped it:

1. Get a free project ID from [Reown Dashboard](https://dashboard.reown.com)
2. Open **shillops-web** → **Environment**
3. Set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` to your ID
4. Click **Manual Deploy** → **Deploy latest commit**

> This variable is baked into the Next.js build — you must redeploy web after changing it.

## 3. Verify

After both services show **Live**:

| Check | URL |
| --- | --- |
| Web app | `https://shillops-web.onrender.com` (your actual URL) |
| API health | `https://shillops-api.onrender.com/health` → `{"ok":true}` |

On the web app:
- Landing page loads
- No amber “API offline” banner (if API is up)
- **Connect wallet** opens WalletConnect modal

## 4. Optional: live X feed (top-100 KOL poll)

On **shillops-api** → **Environment**, add one of:

- `TWITTERAPI_IO_KEY` — TwitterAPI.io key (polls the curated top 100 crypto KOLs every `FEED_POLL_MS`, default **120000**)
- `X_BEARER_TOKEN` — X API v2 bearer token (same poll path)
- `TWITTRAPI_WEBHOOK_SECRET` — TwittrAPI monitor webhook (`whsec_…`) → `POST /webhooks/twittrapi`
- `WEIR_WEBHOOK_SECRET` — Weir monitor webhook secret → `POST /webhooks/weir`
- `X_RADAR_WEBHOOK_SECRET` — optional generic signed radar → `POST /webhooks/x-radar`

Cost model: one global poll of ~100 timelines per tick (not `communities × watches`). Mentions of a community ticker/CA fan into that mint’s feed. Joined members can still share any X status URL without live watches.

Redeploy API. Without poll keys, the feed still works with seeded/demo data + member shares; radar webhooks alone can push matching KOL posts into the live feed.

## 5. After first successful deploy

On **shillops-api** → **Environment**:

- Keep `RUN_SEED=false` (default in `render.yaml`) so restarts don’t re-run the demo seed
- Optionally set `ADMIN_WALLETS` (comma-separated) for admin routes
- Optionally set `CLAIM_SIGNER_KEY` + `CLAIM_REWARD_TOKEN` (and ideally `CLAIM_REDEEMER_ADDRESS`) before enabling on-chain redeem
- Optionally set `TWITTERAPI_IO_KEY` or `X_BEARER_TOKEN` for live X feed + handle verify
- Optionally set `TWITTRAPI_WEBHOOK_SECRET` / `WEIR_WEBHOOK_SECRET` and point the provider at `https://<api-host>/webhooks/twittrapi` or `/webhooks/weir`

## Free tier notes

- Services **spin down after ~15 min idle** — first request after sleep takes ~30–60s (cold start)
- Free Postgres expires after **90 days** — upgrade or export before then
- Render assigns `*.onrender.com` URLs; custom domains available on paid plans

## Troubleshooting

| Problem | Fix |
| --- | --- |
| API deploy fails on migrate | Check **shillops-api** logs; confirm `shillops-db` is provisioned |
| CORS error in browser | Confirm `APP_URL` on API matches web URL exactly (`https://…`, no trailing slash). Localhost + `CORS_ORIGINS` are also allowed. |
| API offline banner on web | Banner stays on “Waking…” for ~90s during free-tier cold start. Open API `/health` directly; if `feedProvider` is `none`, set an X key (below) — that is separate from offline. |
| Feed shows only demo / no live X | Set `TWITTERAPI_IO_KEY`, `X_BEARER_TOKEN`, or radar webhook secrets on **shillops-api**, then redeploy |
| Coin hub holders empty on EVM | Solana works via RPC/Helius. For EVM set `ETHERSCAN_API_KEY` (V2) on **shillops-api**, or rely on Blockscout/Ethplorer free paths + Explorer link |
| Wallet connect broken | Set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` and **redeploy web** |
| Build fails (web) | Check build logs; ensure branch has `output: "standalone"` in `next.config.js` |

## Redeploy after code changes

Push to the connected branch — Render auto-deploys if enabled.

Or: service → **Manual Deploy** → **Deploy latest commit**.

## Merge to main (recommended)

Merge [PR #5](https://github.com/Duynguyen0106/Shillingproject/pull/5), then point the Blueprint at `main` for future updates.
