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

  async function fetchLeaderboardWindow(params) {
    const opts = params || {};
    const limit = Math.max(10, Math.min(100, Math.round(opts.limit || 50)));
    const qs = ['limit=' + encodeURIComponent(limit)];

    if (Number.isInteger(opts.aroundId) && opts.aroundId > 0) {
      qs.push('around_id=' + encodeURIComponent(opts.aroundId));
    } else if (Number.isInteger(opts.aroundScore) && opts.aroundScore >= 0) {
      qs.push('around_score=' + encodeURIComponent(opts.aroundScore));
    } else if (Number.isInteger(opts.offset) && opts.offset >= 0) {
      qs.push('offset=' + encodeURIComponent(opts.offset));
    }

    const res = await requestJson(API_URL + '?' + qs.join('&'), { method: 'GET' }, 5000);
    if (res.ok && res.data && Array.isArray(res.data.scores)) {
      state.status = 'online';
      return {
        ok: true,
        offline: false,
        scores: res.data.scores,
        total: Number(res.data.total || 0),
        offset: Number(res.data.offset || 0),
        limit: Number(res.data.limit || limit),
        targetRank: Number.isInteger(res.data.targetRank) ? res.data.targetRank : null,
        highlightId: Number.isInteger(res.data.highlightId) ? res.data.highlightId : null
      };
    }

    return {
      ok: false,
      offline: true,
      scores: [],
      total: 0,
      offset: 0,
      limit,
      targetRank: null,
      highlightId: null
    };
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

  const MEDALS = ['🥇', '🥈', '🥉'];

  function formatRankLabel(zeroBasedRank) {
    return zeroBasedRank < 3 ? MEDALS[zeroBasedRank] : '#' + (zeroBasedRank + 1);
  }

  function buildScoreRow(opts) {
    const li = document.createElement('li');
    li.className = 'lb-row' + (opts.extraClass ? ' ' + opts.extraClass : '');

    const rankSpan = document.createElement('span');
    rankSpan.className = 'lb-rank';
    rankSpan.textContent = opts.rankText;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'lb-name';
    nameSpan.textContent = opts.nameText;

    if (opts.tagText) {
      const tag = document.createElement('span');
      tag.className = 'lb-row-tag';
      tag.textContent = opts.tagText;
      nameSpan.appendChild(tag);
    }

    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'lb-score';
    scoreSpan.textContent = opts.scoreText;

    li.appendChild(rankSpan);
    li.appendChild(nameSpan);
    li.appendChild(scoreSpan);
    return li;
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

    const cleanPlayer = sanitizeName(opts.highlightName || '').toLowerCase();

    for (let i = 0; i < scores.length; i++) {
      const entry = scores[i];
      const isMe =
        Boolean(cleanPlayer) &&
        entry.name.toLowerCase() === cleanPlayer &&
        (opts.highlightScore === undefined || entry.score === opts.highlightScore);

      listEl.appendChild(
        buildScoreRow({
          rankText: formatRankLabel(i),
          nameText: entry.name,
          scoreText: entry.score + ' m',
          extraClass: isMe ? 'lb-row-me' : ''
        })
      );
    }
  }

  function renderFullList(listEl, statusBadgeEl, metaEl, windowData, options) {
    if (!listEl) return null;
    const opts = options || {};
    listEl.textContent = '';

    if (!windowData || !windowData.ok) {
      if (statusBadgeEl) {
        statusBadgeEl.textContent = 'Offline';
        statusBadgeEl.className = 'lb-pill lb-offline';
      }
      if (metaEl) {
        metaEl.textContent = 'Globale Bestenliste momentan nicht erreichbar.';
      }
      const li = document.createElement('li');
      li.className = 'lb-empty';
      li.textContent = 'Keine Verbindung zur globalen Datenbank.';
      listEl.appendChild(li);
      return null;
    }

    const scores = windowData.scores || [];
    const total = windowData.total || 0;
    const offset = windowData.offset || 0;
    const highlightId = windowData.highlightId;
    const targetRank = windowData.targetRank;
    const targetScore = Number.isInteger(opts.targetScore) ? opts.targetScore : null;
    const cleanPlayer = sanitizeName(opts.playerName || '');

    if (statusBadgeEl) {
      statusBadgeEl.textContent = total + ' Einträge';
      statusBadgeEl.className = 'lb-pill lb-online';
    }

    if (metaEl) {
      if (total === 0) {
        metaEl.textContent = 'Noch keine Einträge vorhanden.';
      } else {
        const startPos = offset + 1;
        const endPos = offset + scores.length;
        const base = 'Plätze ' + startPos + '–' + endPos + ' von ' + total;
        metaEl.textContent = targetRank
          ? base + ' · Dein Lauf: Platz #' + targetRank
          : base;
      }
    }

    const showVirtualMarker =
      !highlightId && targetRank !== null && targetScore !== null && targetScore >= 0;

    if (scores.length === 0) {
      if (showVirtualMarker) {
        const marker = buildScoreRow({
          rankText: formatRankLabel(Math.max(0, targetRank - 1)),
          nameText: cleanPlayer || 'Dein Lauf',
          scoreText: targetScore + ' m',
          extraClass: 'lb-row-marker',
          tagText: 'Dein Lauf'
        });
        listEl.appendChild(marker);
        return marker;
      }
      const empty = document.createElement('li');
      empty.className = 'lb-empty';
      empty.textContent = 'Noch keine globalen Einträge.';
      listEl.appendChild(empty);
      return null;
    }

    let scrollTarget = null;
    let markerInserted = false;

    for (let i = 0; i < scores.length; i++) {
      const entry = scores[i];
      const rank1 = offset + i + 1;

      if (showVirtualMarker && !markerInserted && rank1 >= targetRank) {
        const marker = buildScoreRow({
          rankText: formatRankLabel(targetRank - 1),
          nameText: cleanPlayer || 'Dein Lauf',
          scoreText: targetScore + ' m',
          extraClass: 'lb-row-marker',
          tagText: 'Dein Lauf'
        });
        listEl.appendChild(marker);
        scrollTarget = marker;
        markerInserted = true;
      }

      const isSubmittedRun = Boolean(highlightId && entry.id === highlightId);
      const row = buildScoreRow({
        rankText: formatRankLabel(rank1 - 1),
        nameText: entry.name,
        scoreText: entry.score + ' m',
        extraClass: isSubmittedRun ? 'lb-row-me' : '',
        tagText: isSubmittedRun ? 'Dein Lauf' : ''
      });
      if (isSubmittedRun) {
        scrollTarget = row;
      }
      listEl.appendChild(row);
    }

    if (showVirtualMarker && !markerInserted) {
      const marker = buildScoreRow({
        rankText: formatRankLabel(targetRank - 1),
        nameText: cleanPlayer || 'Dein Lauf',
        scoreText: targetScore + ' m',
        extraClass: 'lb-row-marker',
        tagText: 'Dein Lauf'
      });
      listEl.appendChild(marker);
      scrollTarget = marker;
    }

    return scrollTarget;
  }

  DrehGame.Leaderboard = {
    getState: function () {
      return state;
    },
    sanitizeName,
    validateName,
    fetchTopScores,
    fetchLeaderboardWindow,
    qualifiesForSubmit,
    submitScore,
    computeNextRankGap,
    renderList,
    renderFullList
  };
})(window);
