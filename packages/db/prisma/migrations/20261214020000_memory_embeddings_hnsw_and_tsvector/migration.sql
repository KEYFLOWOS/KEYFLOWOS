-- P1 Memory Unification (Engine E07 / CCA-011):
-- 1. Restore the HNSW cosine vector index on ai_memory_embeddings that was dropped when
--    historical migrations were squashed into 0_baseline/migration.sql (eliminates O(N) scans).
-- 2. Add a generated stored tsvector column + GIN index for deterministic PostgreSQL BM25/ts_rank
--    lexical search paired with pgvector via Reciprocal Rank Fusion (RRF).

CREATE INDEX IF NOT EXISTS "ai_memory_embeddings_embedding_hnsw_idx"
  ON "ai_memory_embeddings"
  USING hnsw ("embedding" vector_cosine_ops);

ALTER TABLE "ai_memory_embeddings"
  ADD COLUMN IF NOT EXISTS "search_tsv" tsvector
  GENERATED ALWAYS AS (to_tsvector('english', coalesce("content", ''))) STORED;

CREATE INDEX IF NOT EXISTS "ai_memory_embeddings_search_tsv_gin_idx"
  ON "ai_memory_embeddings"
  USING gin ("search_tsv");
