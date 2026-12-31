import type { CanonicalModule } from '../authority/module-vocabulary';

/**
 * MEM-CLASS-READ (P137, D-257): the key under which a retrieved fragment's metadata
 * carries its canonical persisted/provenance classification metadata so the unified
 * reader projection can decide access without re-parsing rendered strings.
 */
export const MEMORY_CLASS_METADATA_KEY = '__memoryClass';

/** Reader scope passed to the unified MEM-CLASS-READ projection. */
export interface MemoryReaderContext {
  /** Authenticated member userId in this business, or null for memberless turns / non-members. */
  reader: string | null;
  /** Module read-level predicate (`rankOf(memberModuleLevel(membership, mod)) >= LEVEL_RANK.read`). */
  sight: (module: CanonicalModule) => boolean;
}
