// Cloudflare Pages Function: Global Leaderboard API for "Runter vom Gras!" (Endloswiese)
// D1 binding expected on env.DB

const DEFAULT_TOP_LIMIT = 10;
const FULL_PAGE_LIMIT = 50;
const MAX_LIMIT = 100;
const NAME_MIN_LEN = 3;
const NAME_MAX_LEN = 12;
const SAFE_NAME_RE = /^[A-Za-z0-9ÄÖÜäöüß _-]+$/;

// Physics ceiling from js/physics.js + js/levels.js:
// STRIDE_RADIUS = 42 px, METER_PX = 26 px/m, base omega = 4.75, max omega = 7.15 rad/s.
// Theoretical max average forward velocity = (0.5 * STRIDE_RADIUS * omega_max) / 26 = ~5.775 m/s.
// We grant a modest grace factor (6.2 m/s + 4 m initial stride/rounding tolerance).
const MAX_METERS_PER_SECOND = 6.2;
const SCORE_GRACE_METERS = 4;
const MIN_RUN_DURATION_MS = 250;
const MAX_PLAUSIBLE_SCORE = 100000;

function jsonResponse(payload, status) {
  return new Response(JSON.stringify(payload), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ');
}

function validateSubmission(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Ungültiger Request-Body.' };
  }

  const name = sanitizeName(body.name);
  if (name.length < NAME_MIN_LEN || name.length > NAME_MAX_LEN) {
    return {
      ok: false,
      error: 'Der Name muss zwischen 3 und 12 Zeichen lang sein.'
    };
  }
  if (!SAFE_NAME_RE.test(name)) {
    return {
      ok: false,
      error: 'Der Name darf nur Buchstaben, Zahlen, Leerzeichen, - oder _ enthalten.'
    };
  }

  const score = Number(body.score);
  const durationMs = Number(body.duration_ms);

  if (!Number.isInteger(score) || score <= 0 || score > MAX_PLAUSIBLE_SCORE) {
    return {
      ok: false,
      error: 'Der Score muss eine positive ganze Zahl sein.'
    };
  }

  if (!Number.isInteger(durationMs) || durationMs <= 0) {
    return {
      ok: false,
      error: 'Die Rundenzeit (duration_ms) muss eine positive ganze Zahl sein.'
    };
  }

  const maxAllowed = Math.floor(MAX_METERS_PER_SECOND * (durationMs / 1000) + SCORE_GRACE_METERS);
  if (durationMs < MIN_RUN_DURATION_MS || score > maxAllowed) {
    return {
      ok: false,
      error: 'Score ist für die angegebene Spielzeit physikalisch nicht plausibel.'
    };
  }

  return { ok: true, name, score, durationMs };
}

function parseIntParam(raw, fallback, minVal, maxVal) {
  if (raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(Math.max(n, minVal), maxVal);
}

async function fetchScoresWindow(db, limit, offset) {
  const { results } = await db
    .prepare(
      'SELECT id, name, score, duration_ms, created_at FROM scores ORDER BY score DESC, created_at ASC, id ASC LIMIT ? OFFSET ?'
    )
    .bind(limit, offset)
    .all();
  return Array.isArray(results) ? results : [];
}

async function fetchTotalCount(db) {
  const row = await db.prepare('SELECT COUNT(*) AS total FROM scores').first();
  return row && typeof row.total === 'number' ? row.total : 0;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env || !env.DB) {
    return jsonResponse({ ok: false, error: 'D1 binding DB is not configured.' }, 503);
  }

  try {
    const url = new URL(request.url);
    const params = url.searchParams;
    const hasWindowParams =
      params.has('limit') ||
      params.has('offset') ||
      params.has('around_id') ||
      params.has('around_score');

    if (!hasWindowParams) {
      const scores = await fetchScoresWindow(env.DB, DEFAULT_TOP_LIMIT, 0);
      return jsonResponse({ ok: true, scores }, 200);
    }

    const limit = parseIntParam(params.get('limit'), FULL_PAGE_LIMIT, 1, MAX_LIMIT);
    let offset = parseIntParam(params.get('offset'), 0, 0, 10000000);
    let targetRank = null;
    let highlightId = null;

    const total = await fetchTotalCount(env.DB);

    const aroundIdRaw = params.get('around_id');
    const aroundScoreRaw = params.get('around_score');

    if (aroundIdRaw !== null && aroundIdRaw !== '') {
      const aroundId = parseIntParam(aroundIdRaw, 0, 1, Number.MAX_SAFE_INTEGER);
      if (aroundId > 0) {
        const entry = await env.DB.prepare(
          'SELECT id, score, created_at FROM scores WHERE id = ?'
        )
          .bind(aroundId)
          .first();
        if (entry) {
          const rankRow = await env.DB.prepare(
            'SELECT COUNT(*) + 1 AS rank FROM scores WHERE score > ? OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?)))'
          )
            .bind(entry.score, entry.score, entry.created_at, entry.created_at, entry.id)
            .first();
          targetRank = rankRow && typeof rankRow.rank === 'number' ? rankRow.rank : 1;
          highlightId = entry.id;
          offset = Math.max(0, targetRank - 1 - Math.floor(limit / 2));
        }
      }
    }

    if (targetRank === null && aroundScoreRaw !== null && aroundScoreRaw !== '') {
      const aroundScore = parseIntParam(aroundScoreRaw, -1, 0, MAX_PLAUSIBLE_SCORE);
      if (aroundScore >= 0) {
        const rankRow = await env.DB.prepare(
          'SELECT COUNT(*) + 1 AS rank FROM scores WHERE score > ?'
        )
          .bind(aroundScore)
          .first();
        targetRank = rankRow && typeof rankRow.rank === 'number' ? rankRow.rank : 1;
        offset = Math.max(0, targetRank - 1 - Math.floor(limit / 2));
      }
    }

    if (total > 0 && offset >= total) {
      offset = Math.max(0, total - limit);
    }

    const scores = await fetchScoresWindow(env.DB, limit, offset);
    return jsonResponse(
      {
        ok: true,
        scores,
        total,
        offset,
        limit,
        targetRank,
        highlightId
      },
      200
    );
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Datenbankabfrage fehlgeschlagen.' }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env || !env.DB) {
    return jsonResponse({ ok: false, error: 'D1 binding DB is not configured.' }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Ungültiges JSON.' }, 400);
  }

  const check = validateSubmission(body);
  if (!check.ok) {
    return jsonResponse({ ok: false, error: check.error }, 400);
  }

  try {
    const insertRes = await env.DB.prepare(
      'INSERT INTO scores (name, score, duration_ms) VALUES (?, ?, ?)'
    )
      .bind(check.name, check.score, check.durationMs)
      .run();

    const rankRow = await env.DB.prepare(
      'SELECT COUNT(*) + 1 AS rank FROM scores WHERE score > ?'
    )
      .bind(check.score)
      .first();

    const scores = await fetchScoresWindow(env.DB, DEFAULT_TOP_LIMIT, 0);
    const insertedId =
      insertRes && insertRes.meta && typeof insertRes.meta.last_row_id === 'number'
        ? insertRes.meta.last_row_id
        : null;

    return jsonResponse(
      {
        ok: true,
        entry: {
          id: insertedId,
          name: check.name,
          score: check.score,
          duration_ms: check.durationMs
        },
        rank: rankRow && typeof rankRow.rank === 'number' ? rankRow.rank : null,
        scores
      },
      201
    );
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Score konnte nicht gespeichert werden.' }, 500);
  }
}
