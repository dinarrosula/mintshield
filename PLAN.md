# MintShield — build plan & status

Long Tail hackathon (CoinGecko), **Consumer Apps** track, Superteam Earn.
Submission deadline: **15 Dec 2026, 23:59 UTC**. Don approved; Muse submits
under Don's account. Built 12 Dec 2026.

## Architecture

- **Zero-dependency Node.js app** (Node ≥18, built-in `fetch`): `server.js`
  serves the static frontend and three API routes (`/api/check`,
  `/api/feed`, `/api/search`, plus `/api/health`). No build step;
  `npm install && npm start` is the whole setup.
- **Server-side proxy** for CoinGecko (`lib/coingecko.js`) so the API key
  never reaches the browser; 60s in-memory cache to conserve credits.
  Supports Analyst/paid keys (`pro-api.coingecko.com` + `x-cg-pro-api-key`)
  and Demo keys (`api.coingecko.com` + `x-cg-demo-api-key`) via
  `COINGECKO_KEY_TYPE`. Endpoint/response shapes verified against
  CoinGecko docs (token data, token info incl. `gt_score` and
  `holders.distribution_percentage.top_10`, token pools, trending/new
  pools, pool search); all parsing is defensive (null-safe).
- **Solana reads** (`lib/solana.js`) via public mainnet JSON-RPC:
  `getAccountInfo` jsonParsed (mint/freeze authority, decimals, supply)
  and `getTokenLargestAccounts` (concentration, BigInt math), with one
  retry and a CoinGecko holder-distribution fallback.
- **Scoring** (`lib/scoring.js`): 8 weighted factors = 100 pts, hard caps
  (tiny liquidity ⇒ Danger; mint+freeze active ⇒ never Safe), and an
  honest "Incomplete" verdict when <40% of factor weight is known.
- **Frontend** (`public/`): mobile-first vanilla JS, big paste box,
  name/symbol search, 3 example tokens (USDC/BONK/JUP), verdict card with
  score ring + traffic-light factors, shareable `?token=` links,
  trending/new pools feed, "Data by CoinGecko" attribution throughout.
- **Demo mode**: fictional sample tokens/feed, persistent banner +
  "Sample data (fictional)" attribution; no sample number can be mistaken
  for real data. Without a key, live checks still run Solana-side and
  report partial/Incomplete with a clear explanation.

## Done & tested (12 Dec 2026)

- `npm test` — 9/9 unit tests pass (Safe/Caution/Danger profiles, caps,
  partial data, Incomplete verdict, top-10 fallback, demo fixtures).
- Server run locally; every route exercised:
  - Live Solana checks: USDC (mint+freeze authority active — correct,
    Circle), BONK & JUP (both authorities renounced — correct).
  - Demo checks: DEMO-SAFE 98 Safe, DEMO-CAUTION 65 Caution,
    DEMO-DANGER 7 Danger, all flagged `demo:true`.
  - Feed/search without key: graceful warning payloads; demo feed OK.
  - Bad address → 400 `BAD_ADDRESS`; non-mint address → 400 `NOT_A_MINT`.
- JS syntax-checked (`node --check`) for server, libs, frontend.

## Remaining before submission

1. **CoinGecko Analyst API key** — claim form due **12 Dec 23:59 UTC**;
   key arrives by email. Insert into `.env` on the host (never commit),
   set `COINGECKO_KEY_TYPE=pro`, then re-test `/api/check` + `/api/feed`
   + `/api/search` end-to-end with real data (untested against the live
   API until the key exists — shapes are doc-verified and defensive).
2. **Hosting for live demo** — deploy somewhere with env vars (e.g.
   Render/Railway/Fly free tier). Set `COINGECKO_API_KEY`,
   `COINGECKO_KEY_TYPE=pro`, ideally `SOLANA_RPC_URL` to a free
   Helius/QuickNode endpoint (see risks). Verify the public URL.
3. **GitHub repo** — create under Don's account (`dinarrosula`), push
   (confirm `.env` is not included), public repo link for submission.
4. **Screenshots** — capture the four shots listed in README
   (`screenshots/`), embed in README.
5. **Demo video** — ≤3 min: paste a scammy new token → Danger; check
   BONK/USDC → verdict; show trending feed tap-to-check; mention
   CoinGecko data + Solana checks. Upload (YouTube unlisted) for link.
6. **Eligibility check** — confirm Indonesia is eligible under
   CoinGecko's regional terms before investing more days.
7. **Submit** on Superteam Earn under Don's account: live demo link,
   GitHub repo, video, README. Deadline 15 Dec 23:59 UTC.

## Risks / blockers found

- **Public Solana RPC rate-limits `getTokenLargestAccounts`** (HTTP 429
  "Too many requests for a specific RPC call" observed live, repeatedly).
  Mitigated: one retry + CoinGecko top-10 distribution fallback + factor
  degrades to "unknown". For the hosted demo, set `SOLANA_RPC_URL` to a
  free-tier provider endpoint to make concentration reliable.
- **CoinGecko paths untested live** (no key yet). Response parsing is
  defensive and field names doc-verified, but budget an hour after key
  arrival to fix any shape surprises (esp. search `included` base_token
  and trending/new pool relationships).
- **USDC-type tokens** legitimately keep mint+freeze authority; scoring
  caps them at Caution and the factor text explains the stablecoin
  exception. Acceptable, but be ready to explain in the video.
- **Analyst plan credit limits** unknown until key arrives; 60s cache
  helps. Feed loads 2 calls/page-view (cached), check = 3 calls.
- Holder concentration includes exchange/pool wallets; UI text says so.
