-- Structured title metadata used by the movie and series detail pages.
-- Apply after migrations 001–005.

ALTER TABLE nexora_content
  ADD COLUMN IF NOT EXISTS runtime_seconds INTEGER
    CHECK (runtime_seconds IS NULL OR runtime_seconds > 0),
  ADD COLUMN IF NOT EXISTS director VARCHAR(180),
  ADD COLUMN IF NOT EXISTS cast_names TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS backdrop_url TEXT,
  ADD COLUMN IF NOT EXISTS trailer_video_id VARCHAR(16);
