-- RR-MIGRATION-UNDO-TABLE (V1-72, D-336):
-- Additive isolated migration creating key_undoable_actions for durable,
-- business-scoped KEY undo records (read/written by RR-UNDO-DURABLE).
-- Enables & FORCEs fail-closed PostgreSQL Row-Level Security (app.rls_strict).

CREATE TABLE IF NOT EXISTS "key_undoable_actions" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "action_type" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "original_payload" JSONB NOT NULL,
  "undo_payload" JSONB,
  "actor_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "undone_at" TIMESTAMP(3),
  "undone_by" TEXT,

  CONSTRAINT "key_undoable_actions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "key_undoable_actions_business_id_expires_at_idx"
  ON "key_undoable_actions"("business_id", "expires_at");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'key_undoable_actions_business_id_fkey') THEN
    ALTER TABLE "key_undoable_actions"
      ADD CONSTRAINT "key_undoable_actions_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Fail-closed PostgreSQL RLS (ENABLE + FORCE ROW LEVEL SECURITY + app.rls_strict)
ALTER TABLE public."key_undoable_actions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."key_undoable_actions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON public."key_undoable_actions";
CREATE POLICY tenant_isolation_policy ON public."key_undoable_actions"
  USING (
    (COALESCE(current_setting('app.rls_strict', true), '') <> 'on'
     AND NULLIF(current_setting('app.current_business_id', true), '') IS NULL)
    OR ("business_id")::text = NULLIF(current_setting('app.current_business_id', true), '')
  )
  WITH CHECK (
    (COALESCE(current_setting('app.rls_strict', true), '') <> 'on'
     AND NULLIF(current_setting('app.current_business_id', true), '') IS NULL)
    OR ("business_id")::text = NULLIF(current_setting('app.current_business_id', true), '')
  );
