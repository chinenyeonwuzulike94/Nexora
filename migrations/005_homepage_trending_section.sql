-- Insert activity-backed Trending immediately after Continue Watching while
-- retaining any existing administrator-chosen order. Safe to apply repeatedly.

UPDATE nexora_homepage_sections
SET position = position + 1, updated_at = NOW()
WHERE position > COALESCE(
  (SELECT position FROM nexora_homepage_sections WHERE section_key = 'continue-watching'),
  0
)
AND NOT EXISTS (
  SELECT 1 FROM nexora_homepage_sections WHERE section_key = 'trending'
);

INSERT INTO nexora_homepage_sections (section_key, position)
SELECT
  'trending',
  COALESCE(
    (SELECT position FROM nexora_homepage_sections WHERE section_key = 'continue-watching'),
    COALESCE((SELECT MAX(position) FROM nexora_homepage_sections), 0)
  ) + 1
WHERE NOT EXISTS (
  SELECT 1 FROM nexora_homepage_sections WHERE section_key = 'trending'
);
