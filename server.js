'use strict';
/**
 * MintShield server — zero dependencies, Node >= 18.
 * Serves the static frontend and proxies CoinGecko (key stays server-side)
 * and Solana RPC reads. Run: npm install && npm start
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { scoreToken } = require('./lib/scoring');
const cg = require('./lib/coingecko');
const sol = require('./lib/solana');
const { DEMO_TOKENS, DEMO_FEED } = require('./lib/demo-data');

// --- tiny .env loader (no dotenv dependency) -------------------------------
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    }
  }
} catch (e) {
  console.warn('Could not read .env:', e.message);
}

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body);
}

function poolAgeDays(pool) {
  if (!pool || !pool.poolCreatedAt) return null;
  const t = Date.parse(pool.poolCreatedAt);
  return Number.isFinite(t) ? Math.max(0, (Date.now() - t) / 86400000) : null;
}

function buildResult({ mint, demo, token, info, pool, solana, warnings }) {
  const facts = {
    liquidityUsd: token.totalReserveUsd ?? (pool ? pool.reserveUsd : null),
    poolAgeDays: poolAgeDays(pool),
    mintAuthorityActive: solana ? solana.mintAuthorityActive : null,
    freezeAuthorityActive: solana ? solana.freezeAuthorityActive : null,
    topHolderPct: solana ? solana.topHolderPct : null,
    top10HolderPct: (solana && solana.top10HolderPct) ?? (info ? info.top10Pct : null),
    volume24hUsd: token.volume24hUsd ?? (pool ? pool.volume24hUsd : null),
    priceChange24hPct: pool ? pool.priceChange24hPct : null,
    fdvUsd: token.fdvUsd,
  };
  return {
    demo: Boolean(demo),
    mint,
    token: {
      name: token.name || (info && info.name) || 'Unknown token',
      symbol: token.symbol || (info && info.symbol) || '?',
      imageUrl: token.imageUrl || (info && info.imageUrl) || null,
      priceUsd: token.priceUsd,
      fdvUsd: token.fdvUsd,
      marketCapUsd: token.marketCapUsd,
      totalReserveUsd: facts.liquidityUsd,
      volume24hUsd: facts.volume24hUsd,
      priceChange24hPct: facts.priceChange24hPct,
      gtScore: info ? info.gtScore : null,
      gtVerified: info ? info.gtVerified : null,
      holdersCount: info ? info.holdersCount : null,
    },
    pool: pool
      ? { name: pool.name, dex: pool.dex, reserveUsd: pool.reserveUsd, poolCreatedAt: pool.poolCreatedAt, ageDays: facts.poolAgeDays }
      : null,
    solana: solana
      ? {
          isMint: solana.isMint,
          decimals: solana.decimals,
          mintAuthorityActive: solana.mintAuthorityActive,
          freezeAuthorityActive: solana.freezeAuthorityActive,
          topHolderPct: solana.topHolderPct,
          top10HolderPct: solana.top10HolderPct,
        }
      : null,
    result: scoreToken(facts),
    warnings: warnings || [],
    attribution: demo ? 'Sample data (fictional)' : 'Data by CoinGecko · Solana mainnet RPC',
    checkedAt: new Date().toISOString(),
  };
}

async function handleCheck(url, res) {
  const mint = (url.searchParams.get('token') || '').trim();
  const demo = url.searchParams.get('demo') === '1';
  if (!mint) return sendJson(res, 400, { error: 'Paste a Solana token mint address first.' });

  if (demo) {
    const sample = DEMO_TOKENS[mint] || DEMO_TOKENS['DEMO-CAUTION'];
    return sendJson(res, 200, buildResult({ ...sample, demo: true, warnings: ['Demo mode: this is fictional sample data, not a real token.'] }));
  }

  if (!sol.looksLikeMint(mint)) {
    return sendJson(res, 400, {
      error: 'That does not look like a Solana mint address (32-44 characters). Try searching by name instead.',
      code: 'BAD_ADDRESS',
    });
  }

  const warnings = [];
  // Solana facts first: they work with no API key and validate the mint.
  let solana;
  try {
    solana = await sol.getMintFacts(mint);
  } catch (e) {
    return sendJson(res, e.code === 'MINT_NOT_FOUND' ? 404 : 502, { error: e.message, code: e.code });
  }
  if (!solana.isMint) {
    return sendJson(res, 400, {
      error: 'That address exists on Solana but is not a token mint. Paste the token\'s mint address (the one shown on the token page).',
      code: 'NOT_A_MINT',
    });
  }

  let token = { name: null, symbol: null, priceUsd: null, fdvUsd: null, marketCapUsd: null, totalReserveUsd: null, volume24hUsd: null };
  let info = null;
  let pool = null;

  if (!cg.isConfigured()) {
    warnings.push('CoinGecko data is unavailable: no API key is configured on this server (see README). Showing the Solana on-chain checks only — the score is partial. Try Demo mode to see the full experience.');
  } else {
    const [t, i, pools] = await Promise.allSettled([
      cg.getTokenData(mint),
      cg.getTokenInfo(mint),
      cg.getTokenPools(mint),
    ]);
    if (t.status === 'fulfilled') token = t.value;
    else warnings.push(t.reason.message);
    if (i.status === 'fulfilled') info = i.value;
    if (pools.status === 'fulfilled' && pools.value.length) pool = pools.value[0];
    else if (pools.status === 'fulfilled') warnings.push('CoinGecko found no trading pool for this token — there may be nowhere to sell it.');
    if (t.status === 'rejected' && t.reason.code === 'NOT_FOUND' && !pool) {
      warnings.push('This token has no CoinGecko onchain market data yet. The score below uses only the Solana on-chain checks.');
    }
  }

  return sendJson(res, 200, buildResult({ mint, demo: false, token, info, pool, solana, warnings }));
}

async function handleFeed(url, res) {
  if (url.searchParams.get('demo') === '1') {
    return sendJson(res, 200, { demo: true, ...DEMO_FEED, attribution: 'Sample data (fictional)' });
  }
  if (!cg.isConfigured()) {
    return sendJson(res, 200, {
      demo: false,
      trending: [],
      fresh: [],
      warning: 'CoinGecko API key not configured on this server — the discovery feed needs it. Try Demo mode, or paste a mint address to run the Solana checks.',
    });
  }
  try {
    const feed = await cg.getFeed();
    return sendJson(res, 200, { demo: false, ...feed, attribution: 'Data by CoinGecko' });
  } catch (e) {
    return sendJson(res, 502, { error: e.message, code: e.code });
  }
}

async function handleSearch(url, res) {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) return sendJson(res, 400, { error: 'Type a token name or symbol to search.' });
  if (!cg.isConfigured()) {
    return sendJson(res, 200, {
      results: [],
      warning: 'Search needs the CoinGecko API key, which is not configured on this server. Paste a mint address instead, or try Demo mode.',
    });
  }
  try {
    return sendJson(res, 200, { results: await cg.searchTokens(q), attribution: 'Data by CoinGecko' });
  } catch (e) {
    return sendJson(res, 502, { error: e.message, code: e.code });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, coingeckoConfigured: cg.isConfigured(), solanaRpc: sol.RPC_URL });
    }
    if (url.pathname === '/api/check') return await handleCheck(url, res);
    if (url.pathname === '/api/feed') return await handleFeed(url, res);
    if (url.pathname === '/api/search') return await handleSearch(url, res);
    if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Not found.' });

    // Static files (SPA fallback to index.html for shareable ?token= links)
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const index = path.join(PUBLIC, 'index.html');
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(fs.readFileSync(index));
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(file));
  } catch (e) {
    console.error(e);
    return sendJson(res, 500, { error: 'Something went wrong on the server. Please try again.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`MintShield running at http://localhost:${PORT}`);
    console.log(cg.isConfigured() ? 'CoinGecko API key: configured' : 'CoinGecko API key: NOT configured (demo mode + Solana-only checks available)');
  });
}

module.exports = { server, buildResult };
