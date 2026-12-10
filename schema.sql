-- Cloudflare D1 Schema for "Runter vom Gras!" (Endloswiese Leaderboard)
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Index on score DESC so Top-N leaderboard queries only scan the top rows
CREATE INDEX IF NOT EXISTS idx_scores_score_desc ON scores(score DESC);
