'use strict';
/* MintShield frontend — vanilla JS, talks only to our own /api routes. */

const $ = (id) => document.getElementById(id);
const input = $('tokenInput');
const form = $('checkForm');
const btn = $('checkBtn');
const formError = $('formError');
const resultEl = $('result');
const searchEl = $('searchResults');
const demoToggle = $('demoToggle');
const demoBanner = $('demoBanner');

const isDemo = () => demoToggle.checked;
const looksLikeMint = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fmtUsd(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + n.toFixed(2);
}

function fmtPrice(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1) return '$' + n.toFixed(2);
  if (n >= 0.01) return '$' + n.toFixed(4);
  return '$' + n.toPrecision(3);
}

function fmtAge(iso) {
  if (!iso) return '';
  const days = (Date.now() - Date.parse(iso)) / 86400000;
  if (!Number.isFinite(days)) return '';
  if (days < 1) return Math.max(1, Math.round(days * 24)) + 'h old';
  if (days < 30) return Math.round(days) + 'd old';
  if (days < 365) return Math.round(days / 30) + 'mo old';
  return (days / 365).toFixed(1) + 'y old';
}

function showError(msg) {
  formError.textContent = msg;
  formError.classList.remove('hidden');
}
function clearError() {
  formError.classList.add('hidden');
  formError.textContent = '';
}

function scoreRing(score, verdict) {
  const color = verdict === 'Safe' ? '#2ee6a8' : verdict === 'Caution' ? '#ffb340' : '#ff5c6c';
  const r = 34;
  const c = 2 * Math.PI * r;
  const filled = score === null ? 0 : (score / 100) * c;
  return `
  <svg class="score-ring" width="84" height="84" viewBox="0 0 84 84" role="img" aria-label="Safety score ${score ?? 'unknown'} out of 100">
    <circle cx="42" cy="42" r="${r}" fill="none" stroke="#2a3a5c" stroke-width="9"/>
    <circle cx="42" cy="42" r="${r}" fill="none" stroke="${color}" stroke-width="9"
      stroke-linecap="round" stroke-dasharray="${filled} ${c}" transform="rotate(-90 42 42)"/>
    <text x="42" y="40" text-anchor="middle" fill="#eef2f9" font-size="22" font-weight="800">${score ?? '?'}</text>
    <text x="42" y="56" text-anchor="middle" fill="#9fb0c9" font-size="10">/ 100</text>
  </svg>`;
}

function renderResult(data) {
  const t = data.token;
  const r = data.result;
  const warnings = (data.warnings || []).map((w) => `<div class="warning-note">⚠️ ${esc(w)}</div>`).join('');
  const caps = (r.caps || []).map((w) => `<div class="cap-note">⚠️ ${esc(w)}</div>`).join('');
  const partial = r.partial
    ? '<div class="partial-note">Partial score — some data was unavailable, so this is based only on the checks we could run.</div>'
    : '';
  const factors = r.factors.map((f) => `
    <div class="factor">
      <span class="dot dot-${f.status}" aria-hidden="true"></span>
      <div>
        <h4>${esc(f.label)}</h4>
        <div class="headline">${esc(f.headline)}</div>
        <p>${esc(f.explanation)}</p>
      </div>
      <span class="pts">${f.points === null ? 'no data' : f.points + ' / ' + f.maxPoints}</span>
    </div>`).join('');

  const gt = t.gtScore !== null && t.gtScore !== undefined
    ? `<div class="stat"><div class="k">CoinGecko GT Score</div><div class="v">${esc(t.gtScore)} / 100${t.gtVerified ? ' · verified ✓' : ''}</div></div>`
    : '';

  resultEl.innerHTML = `
  <div class="verdict-card">
    <div class="verdict-top">
      ${scoreRing(r.score, r.verdict)}
      <div class="token-head">
        <div class="token-name">${esc(t.name)} <span class="token-symbol">${esc(t.symbol)}</span></div>
        <div class="mint-addr">${esc(data.mint)}</div>
        <div class="verdict-word verdict-${esc(r.verdict || '')}">${esc(r.verdict || 'Unknown')}</div>
      </div>
    </div>
    <p class="verdict-text">${esc(r.verdictText || '')}</p>
    ${partial}${caps}${warnings}
    <div class="stats">
      <div class="stat"><div class="k">Price</div><div class="v">${fmtPrice(t.priceUsd)}</div></div>
      <div class="stat"><div class="k">Pool liquidity</div><div class="v">${fmtUsd(t.totalReserveUsd)}</div></div>
      <div class="stat"><div class="k">Traded (24h)</div><div class="v">${fmtUsd(t.volume24hUsd)}</div></div>
      <div class="stat"><div class="k">Total value (FDV)</div><div class="v">${fmtUsd(t.fdvUsd)}</div></div>
      ${gt}
      ${data.pool ? `<div class="stat"><div class="k">Main pool</div><div class="v">${esc(data.pool.name || '—')}</div></div>` : ''}
      ${t.holdersCount ? `<div class="stat"><div class="k">Holders</div><div class="v">${Number(t.holdersCount).toLocaleString()}</div></div>` : ''}
    </div>
    <div class="factors">${factors}</div>
    <div class="result-actions">
      <button type="button" id="copyLinkBtn">🔗 Copy shareable link</button>
    </div>
    <p class="attribution">${esc(data.attribution)} · Checked ${new Date(data.checkedAt).toLocaleString()}</p>
  </div>`;
  resultEl.classList.remove('hidden');
  resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

  $('copyLinkBtn').addEventListener('click', async (e) => {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('token', data.mint);
    if (data.demo) url.searchParams.set('demo', '1');
    try {
      await navigator.clipboard.writeText(url.toString());
      e.target.textContent = '✅ Link copied';
    } catch (_) {
      e.target.textContent = url.toString();
    }
    setTimeout(() => { e.target.textContent = '🔗 Copy shareable link'; }, 2500);
  });
}

async function checkToken(mint) {
  clearError();
  searchEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    const params = new URLSearchParams({ token: mint });
    if (isDemo()) params.set('demo', '1');
    const res = await fetch('/api/check?' + params);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Check failed.');
    renderResult(data);
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('token', mint);
    if (isDemo()) url.searchParams.set('demo', '1');
    history.replaceState(null, '', url);
  } catch (e) {
    showError(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check safety';
  }
}

async function searchByName(q) {
  clearError();
  btn.disabled = true;
  btn.textContent = 'Searching…';
  try {
    const res = await fetch('/api/search?q=' + encodeURIComponent(q));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Search failed.');
    if (data.warning) showError(data.warning);
    if (!data.results || !data.results.length) {
      if (!data.warning) showError('No Solana token found for "' + q + '". Try the exact name, or paste the mint address.');
      return;
    }
    searchEl.innerHTML =
      '<p class="muted" style="margin:4px 0">Which one did you mean? (Data by CoinGecko — biggest pool first)</p>' +
      data.results.map((r) => `
        <button type="button" class="search-item" data-mint="${esc(r.mint)}">
          <strong>${esc(r.name || r.poolName || 'Unknown')}</strong> ${esc(r.symbol || '')}
          <span class="muted">· pool ${fmtUsd(r.reserveUsd)} · ${esc(r.mint.slice(0, 6))}…${esc(r.mint.slice(-4))}</span>
        </button>`).join('');
    searchEl.classList.remove('hidden');
    searchEl.querySelectorAll('.search-item').forEach((el) =>
      el.addEventListener('click', () => {
        input.value = el.dataset.mint;
        checkToken(el.dataset.mint);
      }));
  } catch (e) {
    showError(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check safety';
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const value = input.value.trim();
  if (!value) return showError('Paste a token address, or type a token name.');
  if (isDemo()) {
    // In demo mode, map anything to a sample so judges can explore freely.
    const key = value.toUpperCase().includes('SCAM') || value.toUpperCase().includes('DANGER')
      ? 'DEMO-DANGER'
      : value.toUpperCase().includes('SAFE') || value.toUpperCase().includes('USDC')
        ? 'DEMO-SAFE'
        : 'DEMO-CAUTION';
    return checkToken(key);
  }
  if (looksLikeMint(value)) checkToken(value);
  else searchByName(value);
});

document.querySelectorAll('.chip').forEach((chip) =>
  chip.addEventListener('click', () => {
    input.value = chip.dataset.token;
    if (isDemo()) {
      checkToken(chip.textContent.includes('USDC') ? 'DEMO-SAFE' : 'DEMO-CAUTION');
    } else {
      checkToken(chip.dataset.token);
    }
  }));

function poolItem(p) {
  const change = p.priceChange24hPct;
  const changeHtml = change === null || change === undefined
    ? ''
    : `<span class="${change >= 0 ? 'up' : 'down'}">${change >= 0 ? '+' : ''}${Number(change).toFixed(1)}%</span>`;
  return `
  <button type="button" class="pool-item" data-mint="${esc(p.baseMint || '')}">
    <span>
      <span class="pool-name">${esc(p.name || p.baseSymbol || 'Unknown pool')}</span><br>
      <span class="pool-meta">${esc(p.dex || '')} · pool ${fmtUsd(p.reserveUsd)} · ${fmtAge(p.poolCreatedAt)}</span>
    </span>
    <span class="pool-right">${changeHtml}<br><span class="pool-meta">check →</span></span>
  </button>`;
}

async function loadFeed() {
  try {
    const res = await fetch('/api/feed' + (isDemo() ? '?demo=1' : ''));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Feed failed to load.');
    const warn = $('feedWarning');
    if (data.warning) {
      warn.textContent = '⚠️ ' + data.warning;
      warn.classList.remove('hidden');
    } else {
      warn.classList.add('hidden');
    }
    $('trendingList').innerHTML = data.trending.length
      ? data.trending.map(poolItem).join('')
      : '<p class="muted">Nothing to show right now.</p>';
    $('freshList').innerHTML = data.fresh.length
      ? data.fresh.map(poolItem).join('')
      : '<p class="muted">Nothing to show right now.</p>';
    document.querySelectorAll('.pool-item').forEach((el) =>
      el.addEventListener('click', () => {
        if (!el.dataset.mint) return;
        input.value = el.dataset.mint;
        checkToken(el.dataset.mint);
      }));
  } catch (e) {
    $('trendingList').innerHTML = '<p class="muted">' + esc(e.message) + '</p>';
    $('freshList').innerHTML = '';
  }
}

demoToggle.addEventListener('change', () => {
  demoBanner.classList.toggle('hidden', !isDemo());
  resultEl.classList.add('hidden');
  loadFeed();
});

// Deep link: ?token=<mint> (&demo=1)
(function init() {
  const params = new URLSearchParams(location.search);
  if (params.get('demo') === '1') {
    demoToggle.checked = true;
    demoBanner.classList.remove('hidden');
  }
  loadFeed();
  const token = params.get('token');
  if (token) {
    input.value = token;
    checkToken(token);
  }
})();
