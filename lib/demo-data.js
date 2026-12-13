'use strict';
/**
 * DEMO MODE sample data.
 *
 * These tokens are FICTIONAL and every value is invented for UI evaluation
 * only. The server marks every demo response with `demo: true` and the UI
 * shows a persistent "SAMPLE DATA" banner, so sample numbers can never be
 * mistaken for real market data.
 */

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

const DEMO_TOKENS = {
  'DEMO-SAFE': {
    mint: 'DEMO-SAFE',
    token: {
      name: 'Sample Safe Token (DEMO)',
      symbol: 'SAFE',
      imageUrl: null,
      priceUsd: 1.0,
      fdvUsd: 420000000,
      marketCapUsd: 420000000,
      totalReserveUsd: 85000000,
      volume24hUsd: 12000000,
    },
    info: { gtScore: 92, gtVerified: true, holdersCount: 850000 },
    pool: {
      name: 'SAFE / USDC',
      dex: 'sample-dex',
      reserveUsd: 60000000,
      poolCreatedAt: new Date(now - 900 * DAY).toISOString(),
      priceChange24hPct: 0.4,
    },
    solana: {
      isMint: true,
      decimals: 6,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      topHolderPct: 3.2,
      top10HolderPct: 18.5,
    },
  },
  'DEMO-CAUTION': {
    mint: 'DEMO-CAUTION',
    token: {
      name: 'Sample New Meme (DEMO)',
      symbol: 'MEME',
      imageUrl: null,
      priceUsd: 0.00042,
      fdvUsd: 4200000,
      marketCapUsd: 3900000,
      totalReserveUsd: 180000,
      volume24hUsd: 95000,
    },
    info: { gtScore: 48, gtVerified: false, holdersCount: 3200 },
    pool: {
      name: 'MEME / SOL',
      dex: 'sample-dex',
      reserveUsd: 180000,
      poolCreatedAt: new Date(now - 21 * DAY).toISOString(),
      priceChange24hPct: 38.5,
    },
    solana: {
      isMint: true,
      decimals: 6,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      topHolderPct: 14.8,
      top10HolderPct: 41.0,
    },
  },
  'DEMO-DANGER': {
    mint: 'DEMO-DANGER',
    token: {
      name: 'Sample Scam Token (DEMO)',
      symbol: 'SCAM',
      imageUrl: null,
      priceUsd: 0.0021,
      fdvUsd: 21000000,
      marketCapUsd: 21000000,
      totalReserveUsd: 4200,
      volume24hUsd: 61000,
    },
    info: { gtScore: 8, gtVerified: false, holdersCount: 140 },
    pool: {
      name: 'SCAM / SOL',
      dex: 'sample-dex',
      reserveUsd: 4200,
      poolCreatedAt: new Date(now - 0.3 * DAY).toISOString(),
      priceChange24hPct: 412,
    },
    solana: {
      isMint: true,
      decimals: 9,
      mintAuthorityActive: true,
      freezeAuthorityActive: true,
      topHolderPct: 62.0,
      top10HolderPct: 88.0,
    },
  },
};

const DEMO_FEED = {
  trending: [
    { name: 'SAFE / USDC (sample)', baseMint: 'DEMO-SAFE', baseSymbol: 'SAFE', reserveUsd: 60000000, volume24hUsd: 12000000, priceChange24hPct: 0.4, poolCreatedAt: new Date(now - 900 * DAY).toISOString(), dex: 'sample-dex' },
    { name: 'MEME / SOL (sample)', baseMint: 'DEMO-CAUTION', baseSymbol: 'MEME', reserveUsd: 180000, volume24hUsd: 95000, priceChange24hPct: 38.5, poolCreatedAt: new Date(now - 21 * DAY).toISOString(), dex: 'sample-dex' },
  ],
  fresh: [
    { name: 'SCAM / SOL (sample)', baseMint: 'DEMO-DANGER', baseSymbol: 'SCAM', reserveUsd: 4200, volume24hUsd: 61000, priceChange24hPct: 412, poolCreatedAt: new Date(now - 0.3 * DAY).toISOString(), dex: 'sample-dex' },
    { name: 'MEME / SOL (sample)', baseMint: 'DEMO-CAUTION', baseSymbol: 'MEME', reserveUsd: 180000, volume24hUsd: 95000, priceChange24hPct: 38.5, poolCreatedAt: new Date(now - 21 * DAY).toISOString(), dex: 'sample-dex' },
  ],
};

module.exports = { DEMO_TOKENS, DEMO_FEED };
