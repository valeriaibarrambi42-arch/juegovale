CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname TEXT NOT NULL CHECK (length(nickname) BETWEEN 2 AND 20),
  moves INTEGER NOT NULL CHECK (moves BETWEEN 8 AND 1000),
  seconds INTEGER NOT NULL CHECK (seconds BETWEEN 0 AND 86400),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS scores_ranking
ON scores (moves ASC, seconds ASC, created_at ASC);
