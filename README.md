# MintShield 🛡️

**Before you swap, check the token.**

MintShield is a pre-swap safety checker for Solana tokens, built for people
who are new to crypto. Paste a token mint address (or search by name), and
MintShield checks the trading pool and the Solana blockchain itself, then
gives a plain-language verdict — **Safe / Caution / Danger** — with a
0–100 score and every risk factor explained in one simple sentence.

No wallet connection. No jargon. Built for the **Long Tail hackathon
(CoinGecko) — Consumer Apps track** on Superteam Earn.

> Educational safety check only — not financial advice. A "Safe" verdict
> never guarantees profit.

## Quick start

Requires Node.js 18+.

```bash
npm install
cp .env.example .env   # then paste your CoinGecko API key into .env
npm start
```

Open http://localhost:3000

That's it — there are **zero npm dependencies** and no build step.

### No API key yet? Demo mode

Flip the **Demo mode** toggle in the top-right. The whole UI runs on
clearly-labeled fictional sample data (banner on screen, "SAMPLE DATA"
attribution), so the experience can be evaluated without a key. Without a
key and without demo mode, MintShield still runs the live Solana on-chain
checks and honestly reports the score as *Incomplete* instead of guessing.

## Configuration (.env)

| Variable | Meaning |
|---|---|
| `COINGECKO_API_KEY` | Your CoinGecko API key. Server-side only — never sent to the browser, never commit it. |
| `COINGECKO_KEY_TYPE` | `pro` for Analyst/paid plans (default), `demo` for a free Demo key. Selects host + auth header (see below). |
| `COINGECKO_BASE_URL` | Optional override of the API base URL. |
| `SOLANA_RPC_URL` | Optional Solana RPC endpoint. Defaults to public mainnet-beta. A free Helius/QuickNode endpoint is recommended in production (the public endpoint rate-limits holder queries). |
| `PORT` | Optional, default `3000`. |

`.env.example` documents each variable. `.env` is gitignored.

## How the CoinGecko API is used

CoinGecko onchain (GeckoTerminal) data is the core of the product — it
powers the market side of every verdict and the whole discovery feed.
All calls go through the Node server (`lib/coingecko.js`) so the key stays
secret, with a 60-second in-memory cache to conserve credits.

| Endpoint | What MintShield does with it |
|---|---|
| `GET /onchain/networks/solana/tokens/{address}` | Token price, FDV, market cap, 24h volume, **total liquidity across pools** (`total_reserve_in_usd`) |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Top pool: liquidity (`reserve_in_usd`), **pool age** (`pool_created_at`), DEX, 24h price change |
| `GET /onchain/networks/solana/tokens/{address}/info` | **GT Score** + verified badge, holder count, top-10 holder distribution (fallback for concentration) |
| `GET /onchain/networks/solana/trending_pools` | "🔥 Trending pools" discovery feed |
| `GET /onchain/networks/solana/new_pools` | "🆕 Just launched" discovery feed |
| `GET /onchain/search/pools?query=…&network=solana` | Search by token name/symbol for users who don't have an address |

Auth follows CoinGecko's documented split: Analyst/paid keys use
`https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header;
Demo keys use `https://api.coingecko.com/api/v3` with `x-cg-demo-api-key`.
`COINGECKO_KEY_TYPE` switches between them.

**Attribution:** "Data by CoinGecko" is shown next to the discovery feed,
in search results, and on every verdict card, with a link to coingecko.com
in the footer.

## How Solana is used

MintShield reads Solana mainnet directly via JSON-RPC (`lib/solana.js`) —
the checks a price API alone cannot answer:

- `getAccountInfo` (jsonParsed) on the mint account → **mint authority**
  (can the creator print more coins?), **freeze authority** (can they lock
  your coins?), decimals, supply. Works for SPL Token and Token-2022.
- `getTokenLargestAccounts` → **holder concentration** (biggest wallet and
  top-10 share of supply, computed with BigInt precision). If the public
  RPC rate-limits this call, MintShield falls back to CoinGecko's holder
  distribution and labels the factor accordingly.

Read-only: no wallet, no signing, no transactions.

## The score

Eight weighted factors (100 points): pool liquidity 20 · pool age 15 ·
mint authority 15 · freeze authority 10 · holder concentration 15 ·
volume-vs-liquidity health 10 · 24h volatility 5 · FDV-vs-liquidity 10.
Hard caps: under $5K liquidity can never score above Danger; active mint
**and** freeze authority can never be "Safe". If too little data is
available, the verdict is "Incomplete" rather than a guess. Logic lives in
`lib/scoring.js` and is unit-tested (`npm test`).

## Screenshots

Demo mode screenshots (clearly-labeled fictional sample data):

![Home](screenshots/home.png)
![Safe verdict](screenshots/verdict-safe.png)
![Danger verdict](screenshots/verdict-danger.png)
![Demo mode](screenshots/demo-mode.png)

## Project layout

```
server.js            zero-dependency Node server + API routes
lib/coingecko.js     CoinGecko onchain client (key stays server-side)
lib/solana.js        Solana RPC reads (mint facts, holder concentration)
lib/scoring.js       risk scoring + plain-language explanations
lib/demo-data.js     fictional sample data for demo mode (clearly labeled)
public/              mobile-first vanilla JS frontend
test/                scoring unit tests (node:test)
```

## License

MIT
