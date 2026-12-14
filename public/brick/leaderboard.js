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

    if (kind === 'agent' && (r.provider || r.trace_hash)) {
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
  let lastScore = 0;
  let lastMetric = 0;
  let lastLevel = 1;
  let submitting = false;
  let timer = null;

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
    return (opts.handleInput?.value || savedHandle || '').trim();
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

  async function refresh() {
    try {
      const res = await fetch(`${API_BASE}/api/leaderboard?game=${encodeURIComponent(activeGame)}`, {
        mode: 'cors',
      });
      if (!res.ok) return latestData;
      const json = await res.json();
      latestData = {
        humans: Array.isArray(json.humans) ? json.humans : [],
        agents: Array.isArray(json.agents) ? json.agents : [],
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

  async function submitHuman() {
    if (submitting) return;
    const score = Math.floor(lastScore);
    if (score <= 0) {
      if (opts.submitStatus) opts.submitStatus.textContent = 'Score > 0 required first.';
      return;
    }
    const name = (opts.handleInput?.value || '').trim().slice(0, 32);
    if (!name) {
      if (opts.submitStatus) opts.submitStatus.textContent = 'Enter a handle first.';
      opts.handleInput?.focus();
      return;
    }
    try {
      localStorage.setItem('brick-player-handle', name);
    } catch {}

    submitting = true;
    if (opts.submitBtn) opts.submitBtn.disabled = true;
    if (opts.submitStatus) opts.submitStatus.textContent = 'Saving…';
    try {
      const out = await submitEntry({
        game: activeGame,
        kind: 'human',
        name,
        score,
        metric: Math.floor(lastMetric),
        level: Math.floor(lastLevel),
        harness: 'web-player',
      });
      if (opts.submitStatus) {
        opts.submitStatus.textContent = out.improved
          ? `Saved! Ranked #${out.rank} of ${out.total}.`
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
      submitHuman();
    });
  }

  function updateRun({ game, score, metric, level }) {
    if (game && VALID_GAMES.has(game) && game !== activeGame) {
      activeGame = game;
      refresh();
    }
    lastScore = Number(score || 0);
    lastMetric = Number(metric || 0);
    lastLevel = Number(level || 1);
    if (opts.submitBtn && !submitting) {
      opts.submitBtn.disabled = lastScore <= 0;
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
