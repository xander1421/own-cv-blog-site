// Shared Top-100 Players & Top-100 AI Agents Leaderboard + window.brickBench Agent API.
// Connects directly to the persistent Cloudflare Durable Object on kayber-rooms.

export const API_BASE =
  (typeof window !== 'undefined' && window.__BRICK_API_BASE__) ||
  'https://kayber-rooms.alexpruteanu.workers.dev';

const VALID_GAMES = new Set(['tetris', 'racing', 'snake', 'bowling']);

const METRIC_SUFFIX = {
  tetris: 'L',
  racing: 'C',
  snake: 'A',
  bowling: 'X',
};

const METRIC_NAME = {
  tetris: 'lines',
  racing: 'cars',
  snake: 'apples',
  bowling: 'strikes',
};

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderList(el, rows, { game, kind, highlightHandle, emptyText }) {
  if (!el) return;
  if (!rows || !rows.length) {
    el.innerHTML = `<li class="lb-empty">${escapeHtml(emptyText)}</li>`;
    return;
  }
  const suffix = METRIC_SUFFIX[game] || '';
  const meNorm = (highlightHandle || '').trim().toLowerCase();
  const frag = document.createDocumentFragment();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rank = i + 1;
    const isMe = meNorm && (r.name || '').toLowerCase() === meNorm;
    const li = document.createElement('li');
    li.className = `lb-row${rank <= 3 ? ` lb-row--top${rank}` : ''}${isMe ? ' lb-row--me' : ''}`;

    const rankEl = document.createElement('span');
    rankEl.className = 'lb-rank';
    rankEl.textContent = String(rank);

    const nameWrap = document.createElement('span');
    nameWrap.className = 'lb-name-wrap';

    const nameEl = document.createElement('span');
    nameEl.className = 'lb-name';
    nameEl.textContent = r.name || 'Anon';
    nameEl.title = [r.name, r.provider, r.harness].filter(Boolean).join(' · ');
    nameWrap.appendChild(nameEl);

    if (kind === 'human' && r.verified) {
      const meta = document.createElement('span');
      meta.className = 'lb-meta lb-meta--acct';
      meta.textContent = '✓ Account';
      nameWrap.appendChild(meta);
    } else if (kind === 'agent' && (r.provider || r.trace_hash)) {
      const meta = document.createElement('span');
      meta.className = 'lb-meta';
      const bits = [];
      if (r.provider) bits.push(r.provider);
      if (r.trace_hash) bits.push('trace');
      meta.textContent = bits.join(' · ');
      nameWrap.appendChild(meta);
    }

    const scoreWrap = document.createElement('span');
    scoreWrap.className = 'lb-score-wrap';

    const scoreEl = document.createElement('strong');
    scoreEl.className = 'lb-score';
    scoreEl.textContent = fmtNum(r.score);
    scoreWrap.appendChild(scoreEl);

    if (r.metric !== undefined && r.metric !== null && (r.metric > 0 || game === 'bowling')) {
      const mEl = document.createElement('span');
      mEl.className = 'lb-metric';
      mEl.textContent = `${fmtNum(r.metric)}${suffix}`;
      mEl.title = `${r.metric} ${METRIC_NAME[game] || ''}`;
      scoreWrap.appendChild(mEl);
    }

    li.append(rankEl, nameWrap, scoreWrap);
    frag.appendChild(li);
  }
  el.innerHTML = '';
  el.appendChild(frag);
}

export function createLeaderboardController(opts) {
  let activeGame = VALID_GAMES.has(opts.game) ? opts.game : 'tetris';
  let latestData = { humans: [], agents: [] };
  let account = null; // { uid, provider, handle } when signed in via /kayber/#account
  let accountBests = {};
  let lastScore = 0;
  let lastMetric = 0;
  let lastLevel = 1;
  let wasGameOver = false;
  let submitting = false;
  let autoPostTimer = null;
  let lastAutoPostedScore = 0;
  let lastAutoPostedGame = '';
  let runEpoch = 0;
  let timer = null;
  let vaultModPromise = null;
  const getVault = () => {
    if (!vaultModPromise) vaultModPromise = import('/brick/vault-client.js').catch(() => null);
    return vaultModPromise;
  };

  const isOfficialOrigin =
    typeof location !== 'undefined' &&
    location.origin === 'https://www.alexpruteanu.cloud';

  const savedHandle = (() => {
    try {
      return localStorage.getItem('brick-player-handle') || '';
    } catch {
      return '';
    }
  })();

  if (opts.handleInput && savedHandle && !opts.handleInput.value) {
    opts.handleInput.value = savedHandle;
  }

  function currentHandle() {
    return (opts.handleInput?.value || account?.handle || savedHandle || '').trim().slice(0, 32);
  }

  function currentBestOnBoard(handle) {
    const acctBest = accountBests[activeGame]?.score || 0;
    const norm = handle.trim().toLowerCase();
    if (!norm) return acctBest;
    const hit = (latestData.humans || []).find((r) => (r.name || '').toLowerCase() === norm);
    return Math.max(acctBest, hit ? Number(hit.score || 0) : 0);
  }

  function updateAccountHint() {
    if (!opts.submitStatus) return;
    if (account) {
      const best = accountBests[activeGame]?.score;
      opts.submitStatus.innerHTML = best
        ? `<span class="lb-acct-ok">✓ Account synced</span> · PB ${fmtNum(best)} (auto-saves)`
        : `<span class="lb-acct-ok">✓ Account synced</span> · New PBs auto-save permanently.`;
    } else if (isOfficialOrigin) {
      opts.submitStatus.innerHTML =
        'Auto-saves new PBs · <a href="/kayber/#account" class="lb-signin-link">Sign in to sync across devices →</a>';
    }
  }

  async function loadAccountProfile() {
    if (!isOfficialOrigin) return;
    try {
      const res = await fetch('/kayber/api/arcade/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.account?.uid) {
        account = data.account;
        accountBests = data.bests || {};
        if (account.handle && opts.handleInput) {
          opts.handleInput.value = account.handle;
          try { localStorage.setItem('brick-player-handle', account.handle); } catch {}
        }
        updateAccountHint();
        paint();
      } else {
        updateAccountHint();
      }
    } catch {}
  }

  function paint() {
    const humans = latestData.humans || [];
    const agents = latestData.agents || [];
    const handle = currentHandle();

    for (const el of opts.humanLists || []) {
      renderList(el, humans, {
        game: activeGame,
        kind: 'human',
        highlightHandle: handle,
        emptyText: 'No human scores yet — set #1!',
      });
    }
    for (const el of opts.agentLists || []) {
      renderList(el, agents, {
        game: activeGame,
        kind: 'agent',
        highlightHandle: '',
        emptyText: 'No agent benchmarks yet.',
      });
    }
    for (const el of opts.countHumansEls || []) {
      if (el) el.textContent = `${humans.length}/100`;
    }
    for (const el of opts.countAgentsEls || []) {
      if (el) el.textContent = `${agents.length}/100`;
    }
    for (const el of opts.gameLabelEls || []) {
      if (el) el.textContent = activeGame.toUpperCase();
    }
  }

  function mergeHumans(verifiedRows, guestRows) {
    const map = new Map();
    for (const r of guestRows || []) {
      const key = (r.name || '').toLowerCase();
      if (key) map.set(key, r);
    }
    for (const r of verifiedRows || []) {
      const key = (r.name || '').toLowerCase();
      if (!key) continue;
      const prev = map.get(key);
      // Verified registered account always wins (or takes max score if guest had older higher run)
      if (!prev || r.score >= prev.score) {
        map.set(key, { ...r, verified: true });
      } else {
        map.set(key, { ...prev, verified: true });
      }
    }
    return [...map.values()]
      .sort((a, b) => b.score - a.score || (b.metric || 0) - (a.metric || 0) || (a.ts || 0) - (b.ts || 0))
      .slice(0, 100);
  }

  async function refresh() {
    try {
      const roomsPromise = fetch(
        `${API_BASE}/api/leaderboard?game=${encodeURIComponent(activeGame)}`,
        { mode: 'cors' },
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      const acctPromise = isOfficialOrigin
        ? fetch(`/kayber/api/arcade/leaderboard?game=${encodeURIComponent(activeGame)}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null);

      const [roomsJson, acctJson] = await Promise.all([roomsPromise, acctPromise]);
      const guestHumans = Array.isArray(roomsJson?.humans) ? roomsJson.humans : latestData.humans;
      const verifiedHumans = Array.isArray(acctJson?.humans) ? acctJson.humans : [];
      latestData = {
        humans: mergeHumans(verifiedHumans, guestHumans),
        agents: Array.isArray(roomsJson?.agents) ? roomsJson.agents : latestData.agents,
      };
      paint();
      return latestData;
    } catch {
      paint();
      return latestData;
    }
  }

  async function submitEntry(payload) {
    const res = await fetch(`${API_BASE}/api/leaderboard/submit`, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (!res.ok) throw new Error(json.error || `Submit failed (${res.status})`);
    if (Array.isArray(json.top)) {
      if (payload.kind === 'agent') latestData.agents = json.top;
      else latestData.humans = json.top;
      paint();
    } else {
      await refresh();
    }
    return json;
  }

  async function submitHuman({ silent = false } = {}) {
    if (submitting) return;
    const score = Math.floor(lastScore);
    if (score <= 0) {
      if (!silent && opts.submitStatus) opts.submitStatus.textContent = 'Score > 0 required first.';
      return;
    }
    const name = currentHandle();
    if (!name) {
      if (!silent && opts.submitStatus) opts.submitStatus.textContent = 'Enter a handle to auto-save scores.';
      if (!silent) opts.handleInput?.focus();
      return;
    }
    try {
      localStorage.setItem('brick-player-handle', name);
    } catch {}

    submitting = true;
    if (opts.submitBtn) opts.submitBtn.disabled = true;
    if (opts.submitStatus) opts.submitStatus.textContent = silent ? 'Auto-saving new PB…' : 'Saving…';
    try {
      let out;
      if (account && isOfficialOrigin) {
        // Persist permanently to registered account SQLite Durable Object under verified uid
        const res = await fetch('/kayber/api/arcade/score', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            game: activeGame,
            name,
            score,
            metric: Math.floor(lastMetric),
            level: Math.floor(lastLevel),
          }),
        });
        out = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        if (!res.ok) throw new Error(out.error || `Save failed (${res.status})`);
        account.handle = out.handle || name;
        accountBests[activeGame] = {
          score: Math.max(accountBests[activeGame]?.score || 0, out.best || score),
          metric: Math.floor(lastMetric),
          level: Math.floor(lastLevel),
        };
        await refresh();
      } else {
        out = await submitEntry({
          game: activeGame,
          kind: 'human',
          name,
          score,
          metric: Math.floor(lastMetric),
          level: Math.floor(lastLevel),
          harness: 'web-player',
        });
      }
      lastAutoPostedGame = activeGame;
      lastAutoPostedScore = Math.max(lastAutoPostedScore, score);
      if (opts.submitStatus) {
        opts.submitStatus.textContent = out.improved
          ? account
            ? `✓ Account PB saved! Ranked #${out.rank} of ${out.total}.`
            : `Auto-saved PB! Ranked #${out.rank} of ${out.total}.`
          : `PB stands at #${out.rank} (beat it to climb).`;
      }
    } catch (err) {
      if (opts.submitStatus) opts.submitStatus.textContent = String(err.message || err);
    } finally {
      submitting = false;
      if (opts.submitBtn) opts.submitBtn.disabled = lastScore <= 0;
    }
  }

  if (opts.submitForm) {
    opts.submitForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitHuman({ silent: false });
    });
  }

  function scheduleAutoPost(immediate) {
    const handle = currentHandle();
    const score = Math.floor(lastScore);
    if (score <= 0) return;
    if (!handle) {
      if (immediate && opts.submitStatus) {
        opts.submitStatus.textContent = `Score ${fmtNum(score)}! Enter handle to auto-save.`;
      }
      return;
    }
    const knownBest = Math.max(
      lastAutoPostedGame === activeGame ? lastAutoPostedScore : 0,
      currentBestOnBoard(handle),
    );
    if (score <= knownBest) return;

    if (immediate) {
      if (autoPostTimer) {
        clearTimeout(autoPostTimer);
        autoPostTimer = null;
      }
      submitHuman({ silent: true });
      return;
    }
    if (!autoPostTimer) {
      autoPostTimer = setTimeout(() => {
        autoPostTimer = null;
        submitHuman({ silent: true });
      }, 3000);
    }
  }

  function updateRun({ game, score, metric, level, gameOver = false }) {
    if (game && VALID_GAMES.has(game) && game !== activeGame) {
      activeGame = game;
      lastAutoPostedScore = 0;
      lastAutoPostedGame = game;
      wasGameOver = false;
      if (autoPostTimer) {
        clearTimeout(autoPostTimer);
        autoPostTimer = null;
      }
      refresh();
    }
    const prevScore = lastScore;
    lastScore = Number(score || 0);
    lastMetric = Number(metric || 0);
    lastLevel = Number(level || 1);
    if (opts.submitBtn && !submitting) {
      opts.submitBtn.disabled = lastScore <= 0;
    }

    const justFinished = !!gameOver && !wasGameOver;
    wasGameOver = !!gameOver;

    if (justFinished && lastScore > 0) {
      scheduleAutoPost(true);
      runEpoch += 1;
      const runId = `${activeGame}-${Date.now()}-${runEpoch}`;
      const fScore = Math.floor(lastScore);
      const fMetric = Math.floor(lastMetric);
      const suffix = METRIC_SUFFIX[activeGame] || '';
      getVault().then((v) => {
        if (!v) return;
        v.awardPoints({
          game: activeGame,
          runId,
          score: fScore,
          metric: fMetric,
          label: `${activeGame.toUpperCase()} ${fmtNum(fScore)}${fMetric > 0 ? ` (${fMetric}${suffix})` : ''}`,
        });
      });
    } else if (lastScore > prevScore) {
      scheduleAutoPost(false);
    }
  }

  // Expose live AI Agent Benchmark contract on window.brickBench
  window.brickBench = {
    version: '1.0',
    get game() {
      return activeGame;
    },
    apiBase: API_BASE,
    specUrl: `${API_BASE}/api/benchmarks/spec`,
    state() {
      return opts.getSnapshot ? opts.getSnapshot() : null;
    },
    act(action) {
      return opts.onAgentAct ? opts.onAgentAct(action) : false;
    },
    reset(seed) {
      return opts.onAgentReset ? opts.onAgentReset(seed) : false;
    },
    async leaderboard() {
      return refresh();
    },
    async submitAgent({ name, provider = '', harness = 'browser-agent', seed = '', ticks = 0, trace_hash = '' } = {}) {
      const score = Math.floor(lastScore);
      if (score <= 0) throw new Error('Play a live run with score > 0 before submitting.');
      if (!name || !String(name).trim()) throw new Error('Agent model/name is required.');
      return submitEntry({
        game: activeGame,
        kind: 'agent',
        name: String(name).trim().slice(0, 32),
        provider: String(provider || '').trim().slice(0, 24),
        harness: String(harness || 'browser-agent').trim().slice(0, 32),
        score,
        metric: Math.floor(lastMetric),
        level: Math.floor(lastLevel),
        seed: seed ? String(seed) : '',
        ticks: Math.floor(Number(ticks) || 0),
        trace_hash: String(trace_hash || ''),
      });
    },
  };

  paint();
  loadAccountProfile();
  refresh();
  timer = setInterval(refresh, 30_000);

  return {
    refresh,
    updateRun,
    submitHuman,
    destroy() {
      if (timer) clearInterval(timer);
    },
  };
}
