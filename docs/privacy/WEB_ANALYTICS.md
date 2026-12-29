# Calyx web analytics — what is collected

Calyx counts visits to the web app so the team can see whether the testnets are used. The design goal is that analytics data cannot identify a person or a wallet, and that browsers asking not to be tracked are not tracked.

## When nothing is sent

- The browser signals **Global Privacy Control** (`navigator.globalPrivacyControl`) or **Do Not Track**.
- The visitor turned analytics off in **Settings → Usage analytics** (stored as `calyx.analytics=off` in local storage; the visitor id is deleted at the same time). If local storage is blocked, the opt-out still applies in memory for the current page.
- The page is under `/admin`.

The server repeats the check: `POST /api/activity` drops any request that carries a `Sec-GPC: 1` or `DNT: 1` header.

## What is sent and stored

| Field | Stored | Notes |
| --- | --- | --- |
| Visitor id | yes | Random UUID in local storage, replaced every UTC day. Visits on different days cannot be linked. |
| Path | yes | Query string and fragment are stripped in the browser and again on the server. |
| Event type | yes | pageview, heartbeat, wallet connected/disconnected, network switch, session open/claim/settle/refund, faucet request. |
| Wallet connected | yes, as a flag | The wallet **address** is never sent. Older clients that still send one are reduced to the flag on the server. |
| Chain id | yes | Which testnet is selected. |
| Session ref | yes, on session events | The public 32-byte onchain session id, so the admin feed can link to it. Anything else in that field is dropped. |
| Network label | yes, on network switch | The testnet name. |
| User agent, page title, referrer | **no** | Removed. |
| IP address | **no** | Used only in memory, for a one-minute rate limit. |
| Cookies | **no** | `fetch` is sent with `credentials: 'omit'`. |

Events in the recent-activity feed carry **no visitor id**, so the feed cannot be joined back to presence.

## Retention

| Data | Kept for |
| --- | --- |
| Visitor presence | 24 hours |
| Recent-activity feed | 24 hours, at most 500 events |
| Daily counts (visitors, pageviews, wallet connects, session actions) | 31 days |

Storage is Upstash Redis when `KV_REST_API_URL` + `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set, a local JSON file in development, or process memory otherwise. On Vercel, process memory is not shared across function instances and is wiped when an instance is recycled, so the admin dashboard stays at zero until Redis is connected and the project is redeployed. Historical visits from before Redis was connected cannot be backfilled.

These first-party counts will not match Vercel Web Analytics exactly. Vercel uses its own visitor definition and still records some browsers that send Do Not Track. This dashboard drops Global Privacy Control, Do Not Track, the Settings opt-out, and `/admin`, and it treats a visitor as a random id that rotates every UTC day.

## Data from earlier versions

Before this change, presence stored wallet addresses, user agents, full referrers and page titles, kept a permanent visitor id, and kept per-day wallet address sets for 40 days. The store now scrubs that data:

- File storage: legacy fields are dropped whenever the file is read, and the clean data is written back on an admin snapshot read or the next recorded event.
- KV storage: legacy visitor-hash fields are deleted on that visitor's next event or when its hash is read into an admin snapshot; legacy `day:<date>:wallets` sets are deleted for their whole old 40-day lifetime by maintenance and on every admin snapshot read; legacy daily keys older than 31 days are deleted and the rest are capped to the 31-day window; legacy events are filtered on read and removed by maintenance. Old visitor hashes and event lists expire within 48 hours.
- Browsers with a legacy permanent visitor id get a new daily id on their next visit.

## Vercel Web Analytics

`@vercel/analytics` is cookieless. It is mounted through `PrivateAnalytics`, whose `beforeSend` drops events for opted-out browsers and `/admin`, and strips query strings and fragments from every URL.

## What this does not cover

- Injected wallets call public testnet RPC providers directly from the browser; those providers see your IP and addresses.
- Everything onchain (addresses, amounts, sessions, timing) is public.
- Vercel, as the host, sees request IPs in its own logs.

## Files

- `apps/web/src/lib/activityClient.ts` — opt-out checks, daily visitor id, what the browser sends.
- `apps/web/src/app/api/activity/route.ts` — server-side GPC/DNT check and input reduction.
- `apps/web/src/lib/activityStore.ts` — storage, retention and legacy scrubbing.
- `apps/web/src/components/PrivateAnalytics.tsx` — Vercel Web Analytics filter.
