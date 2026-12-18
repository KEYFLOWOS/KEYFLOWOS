import { PACK_RESERVED_KEYS } from '@keyflow/shared';
import type { BusinessMetaTx } from './business-meta';

/**
 * ATLAS-E6 PRE-E6-1 (packet Claude-RSCH-20261217-E6-r2, spec.server.complianceDataWriter,
 * migration M2): the first statement of every Business.complianceData
 * read-modify-write.
 *
 * Business.complianceData is one jsonb bag that several writers read, change
 * and write back whole: the industry pack activation and owner adjustments
 * (pack keys), WorkspaceCapabilityStoreService (capabilityState, FEFO consume
 * included), ForgeService.saveBlueprint (forgeBlueprints) and the owner's
 * profile PATCH (checklist booleans). A writer that reads it without a lock
 * and writes its copy back undoes every write that committed in between
 * (activation and a lot save undoing each other). This takes the business row
 * lock (SELECT ... FOR NO KEY UPDATE, the lock lockBusinessMeta and
 * IdentityService.updateBusiness take on the same row) and then reads the bag
 * on the caller's transaction client, so a concurrent writer that also locks
 * first waits for this transaction and reads its result.
 *
 * The write stays at the caller (as with lockBusinessMeta), so the D-11
 * owner-writes census (core/config/d11-owner-writes.spec.ts) still reads each
 * writer where it writes. core/prisma/compliance-data-writers.spec.ts is the
 * census: every complianceData writer calls this (or, for the profile PATCH,
 * takes the same row lock itself) before it writes.
 *
 * Returns null when there is no such business; nothing is locked then.
 */
export async function lockBusinessComplianceData(
  tx: BusinessMetaTx,
  businessId: string,
): Promise<{ complianceData: Record<string, unknown>; archetype: string | null; name: string } | null> {
  await tx.$queryRaw`SELECT id FROM businesses WHERE id = ${businessId} FOR NO KEY UPDATE`;
  const row = await tx.business.findUnique({
    where: { id: businessId },
    select: { complianceData: true, archetype: true, name: true },
  });
  if (!row) return null;
  return {
    complianceData: asComplianceBag(row.complianceData),
    archetype: row.archetype ?? null,
    name: row.name,
  };
}

/** A stored complianceData value as a plain object (anything else reads as empty). */
export function asComplianceBag(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {};
}

/** The most characters of a refused key's name a refusal repeats. */
const REFUSED_KEY_SHOWN = 32;

/**
 * The problems of a complianceData bag sent to the owner's profile PATCH
 * (packet spec.server.identityPatch, AC7): only checklist booleans, and no
 * PACK_RESERVED_KEYS key (those belong to their owning services). Empty when
 * the bag is absent or acceptable.
 */
export function complianceChecklistProblems(bag: unknown): string[] {
  if (bag === undefined) return [];
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return ['complianceData must be an object of checklist booleans'];
  const problems: string[] = [];
  for (const [key, value] of Object.entries(bag as Record<string, unknown>)) {
    const shown = key.length > REFUSED_KEY_SHOWN ? `${key.slice(0, REFUSED_KEY_SHOWN)}...` : key;
    if ((PACK_RESERVED_KEYS as readonly string[]).includes(key)) {
      problems.push(`complianceData.${shown} is reserved and cannot be written here`);
    } else if (typeof value !== 'boolean') {
      problems.push(`complianceData.${shown} must be a boolean`);
    }
  }
  return problems;
}
