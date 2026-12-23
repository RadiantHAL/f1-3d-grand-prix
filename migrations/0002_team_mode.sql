-- Cloud save for Driver + Team Mode
CREATE TABLE IF NOT EXISTS team_careers (
  username TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 3),
  budget INTEGER NOT NULL DEFAULT 0,
  career_round INTEGER NOT NULL DEFAULT 0,
  rd_tiers TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(rd_tiers)),
  component_wear TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(component_wear)),
  teammate_stats TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(teammate_stats)),
  sponsors TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(sponsors)),
  standings TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(standings)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (username, slot)
);

CREATE TABLE IF NOT EXISTS team_race_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  slot INTEGER NOT NULL,
  career_round INTEGER NOT NULL,
  track_id TEXT NOT NULL,
  result TEXT NOT NULL CHECK (json_valid(result)),
  created_at INTEGER NOT NULL,
  UNIQUE (username, slot, career_round),
  FOREIGN KEY (username, slot) REFERENCES team_careers(username, slot) ON DELETE CASCADE
);
