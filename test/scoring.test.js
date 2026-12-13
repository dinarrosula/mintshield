'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scoreToken } = require('../lib/scoring');
const { DEMO_TOKENS } = require('../lib/demo-data');
const { buildResult } = require('../server');

test('established token scores Safe', () => {
  const r = scoreToken({
    liquidityUsd: 85_000_000,
    poolAgeDays: 900,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    topHolderPct: 3.2,
    volume24hUsd: 12_000_000,
    priceChange24hPct: 0.4,
    fdvUsd: 420_000_000,
  });
  assert.equal(r.verdict, 'Safe');
  assert.ok(r.score >= 70, `score ${r.score}`);
  assert.equal(r.partial, false);
  assert.equal(r.factors.length, 8);
});

test('classic scam profile scores Danger', () => {
  const r = scoreToken({
    liquidityUsd: 4_200,
    poolAgeDays: 0.3,
    mintAuthorityActive: true,
    freezeAuthorityActive: true,
    topHolderPct: 62,
    volume24hUsd: 61_000,
    priceChange24hPct: 412,
    fdvUsd: 21_000_000,
  });
  assert.equal(r.verdict, 'Danger');
  assert.ok(r.score < 45, `score ${r.score}`);
  const mint = r.factors.find((f) => f.id === 'mintAuthority');
  assert.equal(mint.status, 'bad');
  assert.equal(mint.points, 0);
});

test('new meme with fixed supply scores Caution', () => {
  const r = scoreToken({
    liquidityUsd: 180_000,
    poolAgeDays: 21,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    topHolderPct: 14.8,
    volume24hUsd: 95_000,
    priceChange24hPct: 38.5,
    fdvUsd: 4_200_000,
  });
  assert.equal(r.verdict, 'Caution');
  assert.ok(r.score >= 45 && r.score < 70, `score ${r.score}`);
});

test('tiny liquidity caps the score at Danger', () => {
  const r = scoreToken({
    liquidityUsd: 2_000,
    poolAgeDays: 800,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    topHolderPct: 1,
    volume24hUsd: 500,
    priceChange24hPct: 0,
    fdvUsd: 3_000,
  });
  assert.ok(r.score <= 44, `score ${r.score}`);
  assert.equal(r.verdict, 'Danger');
  assert.ok(r.caps.length >= 1);
});

test('mint + freeze authority can never be Safe', () => {
  const r = scoreToken({
    liquidityUsd: 50_000_000,
    poolAgeDays: 1000,
    mintAuthorityActive: true,
    freezeAuthorityActive: true,
    topHolderPct: 1,
    volume24hUsd: 5_000_000,
    priceChange24hPct: 0,
    fdvUsd: 60_000_000,
  });
  assert.ok(r.score <= 69, `score ${r.score}`);
  assert.notEqual(r.verdict, 'Safe');
});

test('missing data yields a partial score, not a crash', () => {
  const r = scoreToken({
    liquidityUsd: null,
    poolAgeDays: null,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    topHolderPct: 4,
    volume24hUsd: null,
    priceChange24hPct: null,
    fdvUsd: null,
  });
  assert.equal(r.partial, true);
  assert.ok(r.score !== null && r.score >= 0 && r.score <= 100);
  assert.equal(r.factors.filter((f) => f.points === null).length, 5);
});

test('demo fixtures produce Safe / Caution / Danger through buildResult', () => {
  const safe = buildResult({ ...DEMO_TOKENS['DEMO-SAFE'], demo: true });
  const caution = buildResult({ ...DEMO_TOKENS['DEMO-CAUTION'], demo: true });
  const danger = buildResult({ ...DEMO_TOKENS['DEMO-DANGER'], demo: true });
  assert.equal(safe.result.verdict, 'Safe');
  assert.equal(caution.result.verdict, 'Caution');
  assert.equal(danger.result.verdict, 'Danger');
  assert.equal(safe.demo, true);
  assert.match(safe.attribution, /Sample data/);
});

test('too little data gives Incomplete, not a guessed verdict', () => {
  const r = scoreToken({
    liquidityUsd: null, poolAgeDays: null,
    mintAuthorityActive: true, freezeAuthorityActive: true,
    topHolderPct: null, top10HolderPct: null,
    volume24hUsd: null, priceChange24hPct: null, fdvUsd: null,
  });
  assert.equal(r.verdict, 'Incomplete');
  assert.equal(r.partial, true);
});

test('top-10 holder distribution works as concentration fallback', () => {
  const r = scoreToken({
    liquidityUsd: 500000, poolAgeDays: 200,
    mintAuthorityActive: false, freezeAuthorityActive: false,
    topHolderPct: null, top10HolderPct: 82,
    volume24hUsd: 50000, priceChange24hPct: 2, fdvUsd: 900000,
  });
  const h = r.factors.find((f) => f.id === 'holders');
  assert.equal(h.status, 'bad');
  assert.match(h.headline, /Top 10 wallets hold 82/);
});
