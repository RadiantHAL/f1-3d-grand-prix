-- Cloudflare D1 (SQLite) schema for F1 3D Grand Prix Multiplayer (up to 22 players)

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  password_hash TEXT,
  host TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'gp_race',
  max_drivers INTEGER NOT NULL DEFAULT 22 CHECK (max_drivers BETWEEN 2 AND 22),
  partner_name TEXT NOT NULL DEFAULT '',
  track_id TEXT NOT NULL DEFAULT 'monza_park',
  transport TEXT NOT NULL DEFAULT 'webrtc_p2p',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS room_players (
  room_id TEXT NOT NULL,
  username TEXT NOT NULL,
  seat INTEGER NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, username),
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lap_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id TEXT NOT NULL,
  username TEXT NOT NULL,
  car_name TEXT NOT NULL,
  best_lap REAL NOT NULL,
  mode TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rooms_visibility_created ON rooms(visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lap_records_track_best ON lap_records(track_id, best_lap ASC);
