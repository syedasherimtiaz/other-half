-- Other Half Collaborative Photo Booth Schema (Supabase / PostgreSQL)

CREATE TABLE IF NOT EXISTS photo_booth_sessions (
  id TEXT PRIMARY KEY,
  creator_token_hash TEXT NOT NULL,
  partner_token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN (
      'created',
      'creator_half_completed',
      'waiting_for_partner',
      'partner_half_completed',
      'completed'
    )
  ),
  song_id TEXT,
  strip_filter TEXT NOT NULL DEFAULT 'bw' CHECK (strip_filter IN ('bw', 'warm', 'original')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
);

CREATE TABLE IF NOT EXISTS songs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES photo_booth_sessions(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('builtin', 'upload')),
  storage_path TEXT,
  licensed_source_reference TEXT,
  duration INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES photo_booth_sessions(id) ON DELETE CASCADE,
  owner_role TEXT NOT NULL CHECK (owner_role IN ('creator', 'partner')),
  pose_number INTEGER NOT NULL CHECK (pose_number BETWEEN 1 AND 4),
  storage_path TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  crop_x REAL NOT NULL DEFAULT 0.5,
  crop_y REAL NOT NULL DEFAULT 0.5,
  crop_zoom REAL NOT NULL DEFAULT 1.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, owner_role, pose_number)
);

CREATE INDEX IF NOT EXISTS idx_photos_session ON photos(session_id);
CREATE INDEX IF NOT EXISTS idx_songs_session ON songs(session_id);

-- Enable Row Level Security (server API routes use service role / signed tokens)
ALTER TABLE photo_booth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE songs ENABLE ROW LEVEL SECURITY;

-- Grant table privileges to service_role (required on newer Supabase projects)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public.photo_booth_sessions TO service_role;
GRANT ALL ON TABLE public.songs TO service_role;
GRANT ALL ON TABLE public.photos TO service_role;

-- Private storage bucket 'booth-media' (non-public)
INSERT INTO storage.buckets (id, name, public)
VALUES ('booth-media', 'booth-media', false)
ON CONFLICT (id) DO NOTHING;

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
