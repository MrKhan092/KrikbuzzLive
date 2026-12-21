-- Initial schema for Krikbuzz

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  batting_team TEXT NOT NULL,
  bowling_team TEXT NOT NULL,
  total_overs INTEGER NOT NULL DEFAULT 20 CHECK (total_overs >= 1),
  max_wickets INTEGER NOT NULL DEFAULT 10 CHECK (max_wickets >= 1),
  loop_number INTEGER NOT NULL DEFAULT 1 CHECK (loop_number >= 1),
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'paused', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed the endless demo match idempotently
INSERT INTO matches (id, title, batting_team, bowling_team, total_overs, max_wickets, loop_number, status)
VALUES ('demo', 'Krikbuzz Demo Match', 'Mumbai Meteors', 'Delhi Dynamos', 20, 10, 1, 'live')
ON CONFLICT (id) DO NOTHING;

-- Monotonic ball sequence across restarts and match loops
CREATE TABLE IF NOT EXISTS balls (
  seq BIGINT PRIMARY KEY CHECK (seq >= 1),
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_number INTEGER NOT NULL CHECK (loop_number >= 1),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  ball_in_over INTEGER NOT NULL CHECK (ball_in_over >= 1 AND ball_in_over <= 6),
  batsman TEXT NOT NULL,
  non_striker TEXT NOT NULL,
  bowler TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (
    outcome IN ('dot', '1', '2', '3', '4', '6', 'wicket', 'wide', 'no_ball')
  ),
  runs_off_bat INTEGER NOT NULL DEFAULT 0 CHECK (runs_off_bat >= 0),
  extras INTEGER NOT NULL DEFAULT 0 CHECK (extras >= 0),
  extra_type TEXT CHECK (extra_type IN ('wide', 'no_ball', 'bye', 'leg_bye') OR extra_type IS NULL),
  total_runs INTEGER GENERATED ALWAYS AS (runs_off_bat + extras) STORED,
  is_legal_ball BOOLEAN NOT NULL DEFAULT TRUE,
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_type TEXT,
  dismissed_batter TEXT,
  commentary TEXT,
  commentary_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    commentary_status IN ('pending', 'generated', 'fallback')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_balls_match_seq
  ON balls (match_id, seq ASC);

CREATE INDEX IF NOT EXISTS idx_balls_match_loop_seq
  ON balls (match_id, loop_number, seq ASC);

CREATE INDEX IF NOT EXISTS idx_balls_match_loop_over
  ON balls (match_id, loop_number, over_number);

-- Over predictions isolated per loop_number so looped matches never clash
CREATE TABLE IF NOT EXISTS predictions (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_number INTEGER NOT NULL CHECK (loop_number >= 1),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  actual_runs INTEGER,
  points INTEGER CHECK (points IN (0, 3, 10) OR points IS NULL),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  scored_at TIMESTAMPTZ,
  UNIQUE (user_id, match_id, loop_number, over_number)
);

CREATE INDEX IF NOT EXISTS idx_predictions_match_loop_over
  ON predictions (match_id, loop_number, over_number);

CREATE INDEX IF NOT EXISTS idx_predictions_user_status
  ON predictions (user_id, status);

-- Fan chat messages (rate limit & moderation enforced before insert)
CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) > 0 AND char_length(body) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_match_created
  ON messages (match_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_user_created
  ON messages (user_id, created_at DESC);

-- Innings summaries per loop (G2)
CREATE TABLE IF NOT EXISTS innings_summaries (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_number INTEGER NOT NULL CHECK (loop_number >= 1),
  stats JSONB NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'generated', 'fallback')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, loop_number)
);
