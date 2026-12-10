-- LC-D41 Phase 3 (EG-028 / M07): Restore PostgreSQL tsvector full-text search trigger & GIN index
--
-- When 0_baseline/migration.sql was squashed, contacts.search_vector remained on
-- the table while the GIN index and BEFORE INSERT OR UPDATE trigger from the
-- archived 20260607000000_contact_fulltext_search migration were omitted, leaving
-- search_vector NULL for every newly inserted or updated contact.
--
-- This idempotent migration restores the GIN index, trigger function, trigger,
-- and backfills rows whose search_vector is currently NULL.

ALTER TABLE contacts ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE INDEX IF NOT EXISTS contacts_search_idx ON contacts USING GIN(search_vector);

CREATE OR REPLACE FUNCTION contacts_search_vector_update()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('english', COALESCE(NEW.first_name, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.last_name, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.email, '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(NEW.phone, '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(NEW.company_name, '')), 'C') ||
    setweight(to_tsvector('english', COALESCE(NEW.display_name, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.segment, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS contacts_search_vector_trigger ON contacts;

CREATE TRIGGER contacts_search_vector_trigger
  BEFORE INSERT OR UPDATE ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION contacts_search_vector_update();

UPDATE contacts
SET search_vector =
  setweight(to_tsvector('english', COALESCE(first_name, '')), 'A') ||
  setweight(to_tsvector('english', COALESCE(last_name, '')), 'A') ||
  setweight(to_tsvector('english', COALESCE(email, '')), 'B') ||
  setweight(to_tsvector('english', COALESCE(phone, '')), 'B') ||
  setweight(to_tsvector('english', COALESCE(company_name, '')), 'C') ||
  setweight(to_tsvector('english', COALESCE(display_name, '')), 'A') ||
  setweight(to_tsvector('english', COALESCE(segment, '')), 'C')
WHERE deleted_at IS NULL
  AND search_vector IS NULL;
