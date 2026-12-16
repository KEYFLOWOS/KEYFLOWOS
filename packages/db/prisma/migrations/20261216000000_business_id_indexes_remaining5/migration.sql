-- KF-DIS-D04-INDEXES: Add missing businessId indexes on the remaining 5 tenant-scoped models
-- identified by scripts/system-map/generate.mjs on main@23851495b.
CREATE INDEX IF NOT EXISTS "courses_business_id_idx" ON "courses"("business_id");
CREATE INDEX IF NOT EXISTS "cohorts_business_id_idx" ON "cohorts"("business_id");
CREATE INDEX IF NOT EXISTS "community_comments_business_id_idx" ON "community_comments"("business_id");
CREATE INDEX IF NOT EXISTS "ai_plan_results_businessId_idx" ON "ai_plan_results"("businessId");
CREATE INDEX IF NOT EXISTS "key_interaction_feedback_businessId_idx" ON "key_interaction_feedback"("businessId");
