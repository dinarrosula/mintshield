'use strict';
/**
 * CoinGecko onchain (GeckoTerminal) API client — server-side only, so the
 * API key never reaches the browser.
 *
 * Key types (per CoinGecko docs):
 *   demo  -> https://api.coingecko.com/api/v3      + x-cg-demo-api-key
 *   pro   -> https://pro-api.coingecko.com/api/v3  + x-cg-pro-api-key
 *            (Analyst and other paid plans use the pro host/header)
 * COINGECKO_BASE_URL can override the host if CoinGecko directs otherwise.
 */

const NETWORK = 'solana';

function config() {
  const key = process.env.COINGECKO_API_KEY || '';
  const type = (process.env.COINGECKO_KEY_TYPE || 'pro').toLowerCase();
  const base =
    process.env.COINGECKO_BASE_URL ||
    (type === 'demo'
      ? 'https://api.coingecko.com/api/v3'
      : 'https://pro-api.coingecko.com/api/v3');
  return { key, type, base: base.replace(/\/$/, '') };
}

function isConfigured() {
  return Boolean(config().key);
}

// Small in-memory cache: hackathon judges clicking around should not burn
// API credits, and pool data does not change second-to-second.
const cache = new Map();
const CACHE_MS = 60 * 1000;

async function cgGet(path) {
  const { key, type, base } = config();
  if (!key) {
    const err = new Error('CoinGecko API key is not configured on the server.');
    err.code = 'NO_KEY';
    throw err;
  }
  const url = base + path;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const headers = { accept: 'application/json' };
  headers[type === 'demo' ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key'] = key;

  let res;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    const err = new Error('Could not reach the CoinGecko API. Please try again in a moment.');
    err.code = 'NETWORK';
    throw err;
  }
  if (res.status === 404) {
    const err = new Error('CoinGecko has no onchain data for this token yet. It may be too new, or the address may be wrong.');
    err.code = 'NOT_FOUND';
    throw err;
  }
  if (res.status === 401 || res.status === 403) {
    const err = new Error('The CoinGecko API key was rejected. Check COINGECKO_API_KEY and COINGECKO_KEY_TYPE in .env.');
    err.code = 'BAD_KEY';
    throw err;
  }
  if (res.status === 429) {
    const err = new Error('CoinGecko rate limit reached. Please wait a minute and try again.');
    err.code = 'RATE_LIMIT';
    throw err;
  }
  if (!res.ok) {
    const err = new Error('CoinGecko API error (HTTP ' + res.status + '). Please try again later.');
    err.code = 'HTTP_' + res.status;
    throw err;
  }
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  return data;
}

const num = (v) => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** Token market data: price, FDV, market cap, volume, total liquidity. */
async function getTokenData(mint) {
  const json = await cgGet(`/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(mint)}`);
  const a = (json && json.data && json.data.attributes) || {};
  return {
    name: a.name || null,
    symbol: a.symbol || null,
    decimals: num(a.decimals),
    imageUrl: a.image_url || null,
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    totalReserveUsd: num(a.total_reserve_in_usd),
    volume24hUsd: a.volume_usd ? num(a.volume_usd.h24) : null,
    coingeckoCoinId: a.coingecko_coin_id || null,
  };
}

/** Token metadata + GeckoTerminal trust score (gt_score), if available. */
async function getTokenInfo(mint) {
  const json = await cgGet(`/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(mint)}/info`);
  const a = (json && json.data && json.data.attributes) || {};
  return {
    name: a.name || null,
    symbol: a.symbol || null,
    imageUrl: a.image_url || null,
    gtScore: num(a.gt_score),
    gtVerified: typeof a.gt_verified === 'boolean' ? a.gt_verified : null,
    holdersCount: a.holders ? num(a.holders.count) : null,
    // holders.distribution_percentage.top_10 (string % of supply, Solana)
    top10Pct:
      a.holders && a.holders.distribution_percentage
        ? num(a.holders.distribution_percentage.top_10)
        : null,
  };
}

function normalizePool(item, included) {
  const a = (item && item.attributes) || {};
  const rel = (item && item.relationships) || {};
  const findIncluded = (type, id) =>
    (included || []).find((x) => x.type === type && x.id === id);
  const dexId = rel.dex && rel.dex.data ? rel.dex.data.id : null;
  const baseId = rel.base_token && rel.base_token.data ? rel.base_token.data.id : null;
  const base = baseId ? findIncluded('token', baseId) : null;
  const baseAttrs = (base && base.attributes) || {};
  // base_token id looks like "solana_<mint>"
  const baseMint =
    baseAttrs.address ||
    (baseId && baseId.startsWith(NETWORK + '_') ? baseId.slice(NETWORK.length + 1) : null);
  return {
    poolAddress: a.address || null,
    name: a.name || null,
    dex: dexId,
    baseMint,
    baseSymbol: baseAttrs.symbol || null,
    baseName: baseAttrs.name || null,
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    volume24hUsd: a.volume_usd ? num(a.volume_usd.h24) : null,
    priceChange24hPct: a.price_change_percentage ? num(a.price_change_percentage.h24) : null,
    poolCreatedAt: a.pool_created_at || null,
  };
}

/** Top pools for a token, biggest first (API order), with DEX included. */
async function getTokenPools(mint) {
  const json = await cgGet(
    `/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(mint)}/pools?include=dex,base_token`
  );
  const pools = (json.data || []).map((p) => normalizePool(p, json.included));
  pools.sort((x, y) => (y.reserveUsd || 0) - (x.reserveUsd || 0));
  return pools;
}

/** Discovery feed: trending + newly created Solana pools. */
async function getFeed() {
  const [trending, fresh] = await Promise.all([
    cgGet(`/onchain/networks/${NETWORK}/trending_pools?include=base_token,dex&duration=24h`),
    cgGet(`/onchain/networks/${NETWORK}/new_pools?include=base_token,dex`),
  ]);
  return {
    trending: (trending.data || []).slice(0, 8).map((p) => normalizePool(p, trending.included)),
    fresh: (fresh.data || []).slice(0, 8).map((p) => normalizePool(p, fresh.included)),
  };
}

/** Search pools by token name/symbol/address; returns candidate tokens. */
async function searchTokens(query) {
  const json = await cgGet(
    `/onchain/search/pools?query=${encodeURIComponent(query)}&network=${NETWORK}&include=base_token,dex`
  );
  const seen = new Map();
  for (const p of json.data || []) {
    const pool = normalizePool(p, json.included);
    if (!pool.baseMint) continue;
    const prev = seen.get(pool.baseMint);
    if (!prev || (pool.reserveUsd || 0) > (prev.reserveUsd || 0)) {
      seen.set(pool.baseMint, pool);
    }
  }
  return [...seen.values()]
    .sort((x, y) => (y.reserveUsd || 0) - (x.reserveUsd || 0))
    .slice(0, 8)
    .map((p) => ({
      mint: p.baseMint,
      name: p.baseName,
      symbol: p.baseSymbol,
      poolName: p.name,
      reserveUsd: p.reserveUsd,
    }));
}

module.exports = { isConfigured, getTokenData, getTokenInfo, getTokenPools, getFeed, searchTokens };
