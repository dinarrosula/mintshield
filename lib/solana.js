'use strict';
/**
 * Solana mainnet reads via a public JSON-RPC endpoint (no key needed).
 * We only read: the mint account (authorities, decimals, supply) and the
 * largest token accounts (holder concentration). No wallet, no signing.
 */

const RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

async function rpc(method, params) {
  let res;
  try {
    res = await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    const err = new Error('Could not reach the Solana network. Please try again in a moment.');
    err.code = 'RPC_NETWORK';
    throw err;
  }
  if (!res.ok) {
    const err = new Error('Solana RPC error (HTTP ' + res.status + ').');
    err.code = 'RPC_HTTP_' + res.status;
    throw err;
  }
  const json = await res.json();
  if (json.error) {
    const err = new Error('Solana RPC error: ' + (json.error.message || 'unknown'));
    err.code = 'RPC_ERROR';
    throw err;
  }
  return json.result;
}

/** True if the string looks like a Solana address (base58, 32-44 chars). */
function looksLikeMint(s) {
  return typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());
}

/**
 * Read mint facts. Returns null fields (not throws) when the account is
 * not a parsed SPL / Token-2022 mint, so the UI can explain gracefully.
 */
async function getMintFacts(mint) {
  const [account, largest] = await Promise.all([
    rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]),
    rpc('getTokenLargestAccounts', [mint]).catch(async () => {
      // Public RPC rate-limits this method hard; one short retry helps.
      await new Promise((r) => setTimeout(r, 1200));
      return rpc('getTokenLargestAccounts', [mint]).catch(() => null);
    }),
  ]);

  const value = account && account.value;
  if (!value) {
    const err = new Error('That address does not exist on Solana. Check you pasted the full token mint address.');
    err.code = 'MINT_NOT_FOUND';
    throw err;
  }
  const parsed = value.data && value.data.parsed;
  const info = parsed && parsed.info;
  const isMint = parsed && parsed.type === 'mint' && info;

  const decimals = isMint ? info.decimals : null;
  const supplyRaw = isMint ? info.supply : null; // string, base units

  let topHolderPct = null;
  let top10HolderPct = null;
  if (largest && Array.isArray(largest.value) && supplyRaw) {
    try {
      const supply = BigInt(supplyRaw);
      if (supply > 0n) {
        const pct = (raw) => Number((BigInt(raw) * 100000n) / supply) / 1000;
        if (largest.value[0]) topHolderPct = pct(largest.value[0].amount);
        const top10Raw = largest.value
          .slice(0, 10)
          .reduce((s, a) => s + BigInt(a.amount), 0n);
        top10HolderPct = Number((top10Raw * 100000n) / supply) / 1000;
      }
    } catch (e) {
      /* leave nulls — concentration unknown */
    }
  }

  return {
    isMint: Boolean(isMint),
    ownerProgram: value.owner || null,
    decimals,
    supplyRaw,
    supplyUi:
      isMint && decimals !== null
        ? Number(BigInt(supplyRaw)) / 10 ** decimals
        : null,
    // null authority = renounced. Only meaningful for a parsed mint.
    mintAuthorityActive: isMint ? info.mintAuthority !== null : null,
    freezeAuthorityActive: isMint ? info.freezeAuthority !== null : null,
    topHolderPct,
    top10HolderPct,
  };
}

module.exports = { getMintFacts, looksLikeMint, RPC_URL };
