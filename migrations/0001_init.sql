-- Schema inicial: Viagem Missionária Nordeste - Assentos do Ônibus LD (Lourdes Tur)

CREATE TABLE IF NOT EXISTS passengers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(normalized_name, phone)
);

CREATE INDEX IF NOT EXISTS idx_passengers_phone ON passengers(phone);

CREATE TABLE IF NOT EXISTS seats (
  seat_number INTEGER PRIMARY KEY CHECK (seat_number BETWEEN 1 AND 44),
  passenger_id INTEGER UNIQUE REFERENCES passengers(id) ON DELETE SET NULL,
  reserved_at TEXT,
  reserved_by TEXT,
  blocked INTEGER NOT NULL DEFAULT 0,
  block_reason TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  passenger_id INTEGER NOT NULL REFERENCES passengers(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_passenger ON sessions(passenger_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('selection_open', 'true');

WITH RECURSIVE cnt(x) AS (
  SELECT 1
  UNION ALL
  SELECT x + 1 FROM cnt WHERE x < 44
)
INSERT OR IGNORE INTO seats (seat_number) SELECT x FROM cnt;

INSERT OR IGNORE INTO passengers (name, normalized_name, phone, role) VALUES
  ('Délia', 'delia', '27995042637', 'admin'),
  ('Gustavo', 'gustavo', '27999060204', 'admin'),
  ('Natan', 'natan', '27995042615', 'admin');
