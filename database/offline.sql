-- ExamGuard AI — Offline Desktop SQLite Schema Reference
CREATE TABLE IF NOT EXISTS offline_packages (
  exam_id TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  signature TEXT NOT NULL,
  downloaded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offline_answers (
  exam_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  answer_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  synced INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (exam_id, question_id)
);

CREATE TABLE IF NOT EXISTS offline_events (
  event_id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  event_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sync_state (
  exam_id TEXT PRIMARY KEY,
  last_sync_at TEXT,
  submitted_at TEXT
);
