'use strict';
/**
 * MintShield risk scoring.
 *
 * Input is a plain object of already-fetched facts (any field may be null
 * when a data source was unavailable). Output is a 0-100 safety score
 * (higher = safer), a plain-language verdict, and one explained factor
 * per check so a first-time crypto user can see *why*.
 *
 * Weights (total 100):
 *   liquidity 20 · pool age 15 · mint authority 15 · freeze authority 10
 *   holder concentration 15 · volume/liquidity 10 · volatility 5
 *   FDV/liquidity 10
 */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

function fmtUsd(n) {
  if (!isNum(n)) return 'unknown';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + n.toFixed(2);
}

function fmtAge(days) {
  if (!isNum(days)) return 'unknown';
  if (days < 1) return 'less than a day';
  if (days < 30) return Math.round(days) + (Math.round(days) === 1 ? ' day' : ' days');
  if (days < 365) return Math.round(days / 30) + ' months';
  return (days / 365).toFixed(1) + ' years';
}

function status(points, max) {
  if (points === null) return 'unknown';
  const r = points / max;
  if (r >= 0.7) return 'good';
  if (r >= 0.35) return 'warn';
  return 'bad';
}

function factor(id, label, points, maxPoints, headline, explanation) {
  return {
    id,
    label,
    points: points === null ? null : Math.round(points * 10) / 10,
    maxPoints,
    status: status(points, maxPoints),
    headline,
    explanation,
  };
}

/**
 * @param {object} f facts:
 *   liquidityUsd, poolAgeDays, mintAuthorityActive (bool|null),
 *   freezeAuthorityActive (bool|null), topHolderPct, top10HolderPct,
 *   volume24hUsd, priceChange24hPct, fdvUsd
 */
function scoreToken(f) {
  const factors = [];

  // --- Liquidity (20): log scale, $1K -> 0, $1M+ -> 20 -------------------
  if (isNum(f.liquidityUsd)) {
    const pts = clamp((20 * (Math.log10(Math.max(f.liquidityUsd, 1)) - 3)) / 3, 0, 20);
    factors.push(factor('liquidity', 'Money in the pool', pts, 20,
      fmtUsd(f.liquidityUsd) + ' of liquidity',
      f.liquidityUsd >= 250000
        ? 'There is plenty of money in the trading pool, so buying and selling should work smoothly.'
        : f.liquidityUsd >= 50000
          ? 'The pool is modest — a medium-sized sell could move the price a lot.'
          : 'Very little money is in the pool, so the price can crash (or you may not be able to sell) very easily.'));
  } else {
    factors.push(factor('liquidity', 'Money in the pool', null, 20,
      'Liquidity unknown', 'We could not read the pool size, so treat this token with extra care.'));
  }

  // --- Pool age (15) -------------------------------------------------------
  if (isNum(f.poolAgeDays)) {
    const d = f.poolAgeDays;
    const pts = d >= 365 ? 15 : d >= 180 ? 12 : d >= 90 ? 10 : d >= 30 ? 7 : d >= 7 ? 4 : d >= 1 ? 2 : 0;
    factors.push(factor('poolAge', 'How long it has traded', pts, 15,
      'Trading for ' + fmtAge(d),
      d >= 90
        ? 'This token has been trading for a while, which is a good sign — most scams disappear within days.'
        : d >= 7
          ? 'It is still new. Many risky tokens look fine in their first weeks, then collapse.'
          : 'It only just started trading. Brand-new tokens are the riskiest kind — anyone can launch one in minutes.'));
  } else {
    factors.push(factor('poolAge', 'How long it has traded', null, 15,
      'Age unknown', 'We could not tell when trading started.'));
  }

  // --- Mint authority (15) -------------------------------------------------
  if (f.mintAuthorityActive === false) {
    factors.push(factor('mintAuthority', 'Can more coins be created?', 15, 15,
      'No — supply is fixed',
      'Nobody can create more of this token, so your share cannot be diluted.'));
  } else if (f.mintAuthorityActive === true) {
    factors.push(factor('mintAuthority', 'Can more coins be created?', 0, 15,
      'Yes — mint authority is active',
      'Whoever controls this token can create unlimited new coins and make yours worth less. Major red flag — the only common exception is a regulated stablecoin like USDC, which keeps this power on purpose.'));
  } else {
    factors.push(factor('mintAuthority', 'Can more coins be created?', null, 15,
      'Unknown', 'We could not read this from the Solana blockchain.'));
  }

  // --- Freeze authority (10) ----------------------------------------------
  if (f.freezeAuthorityActive === false) {
    factors.push(factor('freezeAuthority', 'Can your coins be frozen?', 10, 10,
      'No — nobody can freeze them',
      'Nobody has the power to lock your tokens so you cannot sell them.'));
  } else if (f.freezeAuthorityActive === true) {
    factors.push(factor('freezeAuthority', 'Can your coins be frozen?', 0, 10,
      'Yes — freeze authority is active',
      'Whoever controls this token could freeze your wallet so you can never sell. Major red flag — the only common exception is a regulated stablecoin like USDC, which keeps this power on purpose.'));
  } else {
    factors.push(factor('freezeAuthority', 'Can your coins be frozen?', null, 10,
      'Unknown', 'We could not read this from the Solana blockchain.'));
  }

  // --- Holder concentration (15) ------------------------------------------
  if (isNum(f.topHolderPct)) {
    const p = f.topHolderPct;
    const pts = p <= 5 ? 15 : p <= 10 ? 12 : p <= 20 ? 8 : p <= 35 ? 4 : 0;
    factors.push(factor('holders', 'Who owns the coins?', pts, 15,
      'Biggest wallet holds ' + p.toFixed(1) + '%',
      p <= 10
        ? 'Ownership is spread out, so no single wallet can dump the price on its own. (The biggest wallet may be an exchange or pool.)'
        : p <= 20
          ? 'One wallet holds a large share — if it sells, the price could drop hard. (It may be an exchange or pool wallet.)'
          : 'A single wallet controls a huge share and could crash the price by selling. (It may be an exchange or pool wallet — check before trusting.)'));
  } else if (isNum(f.top10HolderPct)) {
    // Fallback when the RPC largest-accounts call is unavailable:
    // CoinGecko's holder distribution (top 10 wallets, % of supply).
    const p = f.top10HolderPct;
    const pts = p <= 20 ? 15 : p <= 35 ? 12 : p <= 50 ? 8 : p <= 70 ? 4 : 0;
    factors.push(factor('holders', 'Who owns the coins?', pts, 15,
      'Top 10 wallets hold ' + p.toFixed(1) + '%',
      p <= 35
        ? 'Ownership is reasonably spread out. (Top wallets may include exchanges and pools.)'
        : 'A small group of wallets controls most of the supply — if they sell, the price could crash. (They may include exchanges and pools — check before trusting.)'));
  } else {
    factors.push(factor('holders', 'Who owns the coins?', null, 15,
      'Unknown', 'We could not read the largest holders from the Solana blockchain.'));
  }

  // --- Volume vs liquidity (10) -------------------------------------------
  if (isNum(f.volume24hUsd) && isNum(f.liquidityUsd) && f.liquidityUsd > 0) {
    const r = f.volume24hUsd / f.liquidityUsd;
    const pts = r >= 0.05 && r <= 2 ? 10 : r > 2 && r <= 5 ? 6 : r > 5 ? 3 : r >= 0.01 ? 5 : 2;
    factors.push(factor('volume', 'Is trading healthy?', pts, 10,
      fmtUsd(f.volume24hUsd) + ' traded in 24h',
      pts >= 10
        ? 'People are actively trading it at a normal pace compared with the pool size.'
        : r > 2
          ? 'Trading volume is unusually high compared with the pool — that can mean hype, bots, or fake volume.'
          : 'Almost nobody traded it in the last day, so it may be hard to sell when you want to.'));
  } else {
    factors.push(factor('volume', 'Is trading healthy?', null, 10,
      'Unknown', 'We could not read 24-hour trading volume.'));
  }

  // --- Volatility (5) ------------------------------------------------------
  if (isNum(f.priceChange24hPct)) {
    const a = Math.abs(f.priceChange24hPct);
    const pts = a <= 5 ? 5 : a <= 15 ? 4 : a <= 30 ? 2 : a <= 60 ? 1 : 0;
    factors.push(factor('volatility', 'Price swings (24h)', pts, 5,
      (f.priceChange24hPct >= 0 ? '+' : '') + f.priceChange24hPct.toFixed(1) + '% in 24h',
      a <= 15
        ? 'The price has been fairly calm over the last day.'
        : 'The price is swinging wildly — it can fall just as fast as it rose.'));
  } else {
    factors.push(factor('volatility', 'Price swings (24h)', null, 5,
      'Unknown', 'We could not read the 24-hour price change.'));
  }

  // --- FDV vs liquidity (10) ----------------------------------------------
  if (isNum(f.fdvUsd) && isNum(f.liquidityUsd) && f.liquidityUsd > 0) {
    const r = f.fdvUsd / f.liquidityUsd;
    const pts = r <= 2 ? 10 : r <= 5 ? 8 : r <= 10 ? 5 : r <= 25 ? 2 : 0;
    factors.push(factor('fdv', 'Value vs real money backing it', pts, 10,
      fmtUsd(f.fdvUsd) + ' total value, ' + r.toFixed(1) + 'x the pool',
      pts >= 8
        ? 'The token\'s total value is well backed by real money in the pool.'
        : 'The headline value is many times bigger than the real money in the pool — that value can evaporate quickly.'));
  } else {
    factors.push(factor('fdv', 'Value vs real money backing it', null, 10,
      'Unknown', 'We could not read the token\'s total value.'));
  }

  // --- Combine -------------------------------------------------------------
  const known = factors.filter((x) => x.points !== null);
  const earned = known.reduce((s, x) => s + x.points, 0);
  const possible = known.reduce((s, x) => s + x.maxPoints, 0);
  const partial = possible < 100;
  let score = possible > 0 ? Math.round((earned / possible) * 100) : null;

  const caps = [];
  if (score !== null && isNum(f.liquidityUsd) && f.liquidityUsd < 5000 && score > 44) {
    score = 44;
    caps.push('Score capped: with under $5K in the pool, this token is too easy to manipulate to be called anything but dangerous.');
  }
  if (score !== null && f.mintAuthorityActive === true && f.freezeAuthorityActive === true && score > 69) {
    score = 69;
    caps.push('Score capped: the creator can both print new coins and freeze yours, so it can never be called "Safe".');
  }

  let verdict = null;
  let verdictText = null;
  if (score !== null && possible < 40) {
    // Too little data for an honest Safe/Caution/Danger call (e.g. no
    // CoinGecko key configured). Say so instead of guessing.
    verdict = 'Incomplete';
    score = null; // do not show a number we cannot stand behind
    verdictText = 'We could only run some of the checks, so there is no honest overall verdict yet. Read the individual checks below, and do not buy based on this alone.';
  } else if (score !== null) {
    if (score >= 70) {
      verdict = 'Safe';
      verdictText = 'This token passes the basic safety checks. That does not guarantee profit — prices can still fall — but the usual scam traps are not present.';
    } else if (score >= 45) {
      verdict = 'Caution';
      verdictText = 'Mixed signals. Some checks look fine and some do not. Only consider money you can afford to lose, and read each check below.';
    } else {
      verdict = 'Danger';
      verdictText = 'Several serious red flags. Tokens like this are how beginners most often lose everything. We strongly suggest staying away.';
    }
  }

  return { score, verdict, verdictText, partial, caps, factors };
}

module.exports = { scoreToken, fmtUsd, fmtAge };
