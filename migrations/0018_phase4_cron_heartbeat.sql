-- C17: heartbeat del Cron para SLO y alertas externas.
-- Aditiva. Una sola fila (id = 1). Sin datos de usuarios ni secretos.

CREATE TABLE IF NOT EXISTS cron_heartbeat (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_tick_at INTEGER NOT NULL,
  last_success_at INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  last_error TEXT,
  updated_at INTEGER NOT NULL
);
