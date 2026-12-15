/**
 * Compatibility re-export of the canonical U05-R1 / LC-D40a operation registry
 * and unified model authorization policy (located under `core/ai/` to preserve
 * acyclic module DAG boundaries per ARCH-DAG-02).
 */
export * from '../../core/ai/llm-mechanism-registry';
export * from '../../core/ai/model-authorization-policy';
