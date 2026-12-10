(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});

  const API_URL = '/api/scores';
  const NAME_MIN_LEN = 3;
  const NAME_MAX_LEN = 12;
  const SAFE_NAME_RE = /^[A-Za-z0-9ÄÖÜäöüß _-]+$/;

  const state = {
    scores: [],
    status: 'idle' // 'idle' | 'loading' | 'online' | 'offline'
  };

  function sanitizeName(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().replace(/\s+/g, ' ');
  }

  function validateName(raw) {
    const cleanName = sanitizeName(raw);
    if (!cleanName) {
      return { ok: false, cleanName: '', error: 'Bitte 3–12 Zeichen eingeben.' };
    }
    if (cleanName.length < NAME_MIN_LEN || cleanName.length > NAME_MAX_LEN) {
      return { ok: false, cleanName, error: 'Name: 3 bis 12 Zeichen.' };
    }
    if (!SAFE_NAME_RE.test(cleanName)) {
      return { ok: false, cleanName, error: 'Nur Buchstaben, Zahlen, Leerzeichen, - oder _.' };
    }
    return { ok: true, cleanName, error: '' };
  }

  async function requestJson(url, options, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer = null;
    if (controller && timeoutMs) {
      timer = global.setTimeout(function () {
        controller.abort();
      }, timeoutMs);
    }

    try {
      const fetchOpts = Object.assign(
        {
          cache: 'no-store',
          headers: { Accept: 'application/json' }
        },
        options || {}
      );
      if (controller) {
        fetchOpts.signal = controller.signal;
      }
      const res = await global.fetch(url, fetchOpts);
      const ct = (res.headers && res.headers.get('content-type')) || '';
      if (!ct.includes('application/json')) {
        return { ok: false, status: res.status, offline: true, data: null };
      }
      const data = await res.json();
      return { ok: res.ok && Boolean(data && data.ok), status: res.status, offline: false, data };
    } catch (err) {
      return { ok: false, status: 0, offline: true, data: null };
    } finally {
      if (timer !== null) {
        global.clearTimeout(timer);
      }
    }
  }

  async function fetchTopScores() {
    if (state.status === 'idle') {
      state.status = 'loading';
    }
    const res = await requestJson(API_URL, { method: 'GET' }, 4000);
    if (res.ok && res.data && Array.isArray(res.data.scores)) {
      state.scores = res.data.scores;
      state.status = 'online';
      return { ok: true, scores: state.scores };
    }
    state.status = 'offline';
    return { ok: false, scores: state.scores, offline: true };
  }

  function qualifiesForSubmit(score, prevLocalBest) {
    if (!Number.isInteger(score) || score <= 0) return false;
    if (score > prevLocalBest) return true;
    if (state.status === 'online') {
      if (state.scores.length < 10) return true;
      const tenth = state.scores[state.scores.length - 1];
      if (tenth && score > tenth.score) return true;
    }
    return false;
  }

  async function submitScore(rawName, score, durationMs) {
    const check = validateName(rawName);
    if (!check.ok) {
      return { ok: false, error: check.error, offline: false };
    }
    const res = await requestJson(
      API_URL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          name: check.cleanName,
          score: Math.round(score),
          duration_ms: Math.max(1, Math.round(durationMs))
        })
      },
      5000
    );

    if (res.ok && res.data) {
      if (Array.isArray(res.data.scores)) {
        state.scores = res.data.scores;
      }
      state.status = 'online';
      return {
        ok: true,
        rank: res.data.rank || null,
        scores: state.scores,
        entry: res.data.entry || null
      };
    }

    if (res.offline || res.status === 503 || res.status === 404) {
      state.status = 'offline';
      return { ok: false, offline: true, error: 'Globaler Highscore offline.' };
    }

    return {
      ok: false,
      offline: false,
      error: (res.data && res.data.error) || 'Speichern fehlgeschlagen.'
    };
  }

  function computeNextRankGap(score, localBest) {
    if (state.status === 'online' && state.scores.length > 0) {
      let targetIdx = -1;
      for (let i = state.scores.length - 1; i >= 0; i--) {
        if (state.scores[i].score > score) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx === -1) {
        if (score >= state.scores[0].score && score > 0) {
          return { text: '👑 Platz #1 in der Endloswiese!', highlight: 'gold' };
        }
      } else {
        const nextEntry = state.scores[targetIdx];
        const diff = nextEntry.score - score;
        return {
          text: 'Noch ' + diff + ' m bis Platz #' + (targetIdx + 1) + ' (' + nextEntry.name + ')',
          highlight: 'chase'
        };
      }
    }

    if (score > localBest && score > 0) {
      return { text: '🏆 Neuer persönlicher Rekord!', highlight: 'gold' };
    }
    if (localBest > score) {
      return {
        text: 'Noch ' + (localBest - score) + ' m bis zu deinem Rekord (' + localBest + ' m)',
        highlight: 'chase'
      };
    }
    if (score > 0 && score === localBest) {
      return { text: 'Rekord eingestellt! (' + localBest + ' m)', highlight: 'gold' };
    }
    return { text: 'Los geht’s – hol dir deinen ersten Rekord!', highlight: 'neutral' };
  }

  function renderList(listEl, statusBadgeEl, options) {
    if (!listEl) return;
    const opts = options || {};
    const scores = state.scores;

    if (statusBadgeEl) {
      if (state.status === 'online') {
        statusBadgeEl.textContent = 'Global Top 10';
        statusBadgeEl.className = 'lb-pill lb-online';
      } else if (state.status === 'loading') {
        statusBadgeEl.textContent = 'Lädt…';
        statusBadgeEl.className = 'lb-pill';
      } else {
        statusBadgeEl.textContent = 'Lokal-Modus';
        statusBadgeEl.className = 'lb-pill lb-offline';
      }
    }

    listEl.textContent = '';

    if (state.status === 'offline' && scores.length === 0) {
      const li = document.createElement('li');
      li.className = 'lb-empty';
      li.textContent =
        opts.localBest > 0
          ? 'Globaler Highscore gerade nicht erreichbar – dein Lokal-Rekord: ' + opts.localBest + ' m'
          : 'Globaler Highscore gerade nicht erreichbar – es zählt dein Lokal-Rekord.';
      listEl.appendChild(li);
      return;
    }

    if (scores.length === 0) {
      const li = document.createElement('li');
      li.className = 'lb-empty';
      li.textContent =
        state.status === 'loading'
          ? 'Bestenliste wird geladen…'
          : 'Noch keine Einträge – sei die Nummer 1!';
      listEl.appendChild(li);
      return;
    }

    const medals = ['🥇', '🥈', '🥉'];
    const cleanPlayer = sanitizeName(opts.highlightName || '').toLowerCase();

    for (let i = 0; i < scores.length; i++) {
      const entry = scores[i];
      const li = document.createElement('li');
      li.className = 'lb-row';
      if (
        cleanPlayer &&
        entry.name.toLowerCase() === cleanPlayer &&
        (opts.highlightScore === undefined || entry.score === opts.highlightScore)
      ) {
        li.classList.add('lb-row-me');
      }

      const rankSpan = document.createElement('span');
      rankSpan.className = 'lb-rank';
      rankSpan.textContent = i < 3 ? medals[i] : '#' + (i + 1);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'lb-name';
      nameSpan.textContent = entry.name;

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'lb-score';
      scoreSpan.textContent = entry.score + ' m';

      li.appendChild(rankSpan);
      li.appendChild(nameSpan);
      li.appendChild(scoreSpan);
      listEl.appendChild(li);
    }
  }

  DrehGame.Leaderboard = {
    getState: function () {
      return state;
    },
    sanitizeName,
    validateName,
    fetchTopScores,
    qualifiesForSubmit,
    submitScore,
    computeNextRankGap,
    renderList
  };
})(window);
