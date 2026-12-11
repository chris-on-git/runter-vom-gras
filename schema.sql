-- Cloudflare D1 Schema for "Runter vom Gras!" (Endloswiese Leaderboard)
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Index on score DESC for Top-N leaderboard queries
CREATE INDEX IF NOT EXISTS idx_scores_score_desc ON scores(score DESC);

-- Composite index for fast deterministic windowed pagination & rank lookups
CREATE INDEX IF NOT EXISTS idx_scores_rank ON scores(score DESC, created_at ASC, id ASC);
