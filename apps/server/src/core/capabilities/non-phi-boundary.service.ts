import { Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import {
  scanForPhiViolation,
  getIndustryArchetypePack,
  type WorkspaceComplianceMode,
  type NonPhiCheckResult,
} from '@keyflow/shared';

interface BusinessComplianceLookup {
  business?: {
    findUnique?: (args: {
      where: { id: string };
      select: { archetype: true; complianceData: true };
    }) => Promise<{ archetype?: string | null; complianceData?: unknown } | null>;
  };
}

// ATLAS-E6 (AC11): no pack id here; a NON_PHI pack is resolved from its pack data
// (getIndustryArchetypePack(...).complianceMode) above this fallback. The 'clinic'
// keyword follows E1 Q3.
const NON_PHI_ARCHETYPE_KEYWORDS = new Set<string>([
  'clinic',
]);

/**
 * Reusable runtime Non-PHI compliance boundary guard (LC-D57c / D-388).
 *
 * Enforces fail-closed rejection of clinical PHI fields/markers on workspaces
 * operating under `NON_PHI_PRACTICE` mode (e.g., audiology practices, non-PHI
 * clinic front offices, medical equipment distribution, and professional
 * medical associations).
 */
@Injectable()
export class NonPhiBoundaryService {
  private readonly logger = new Logger(NonPhiBoundaryService.name);

  resolveComplianceMode(
    archetypePackId?: string | null,
    explicitMode?: WorkspaceComplianceMode | null,
  ): WorkspaceComplianceMode {
    if (explicitMode === 'NON_PHI_PRACTICE') {
      return 'NON_PHI_PRACTICE';
    }
    if (archetypePackId) {
      const normalized = archetypePackId.trim().toLowerCase();
      const pack = getIndustryArchetypePack(normalized);
      if (pack?.complianceMode === 'NON_PHI_PRACTICE') {
        return 'NON_PHI_PRACTICE';
      }
      if (NON_PHI_ARCHETYPE_KEYWORDS.has(normalized)) {
        return 'NON_PHI_PRACTICE';
      }
      if (pack) return pack.complianceMode;
    }
    if (explicitMode === 'STANDARD') {
      return 'STANDARD';
    }
    return 'STANDARD';
  }

  /**
   * Resolve a business's active compliance mode directly from `Business.complianceData`
   * and `Business.archetype` without requiring any schema migration.
   *
   * U06 (Defect D-01): Fails CLOSED to `NON_PHI_PRACTICE` whenever tenant context,
   * lookup client, business row, or database resolution fails — never silently
   * downgrades a restricted workspace to `STANDARD`.
   */
  async resolveBusinessComplianceMode(
    prismaClient: unknown,
    businessId: string,
  ): Promise<WorkspaceComplianceMode> {
    const client = prismaClient as BusinessComplianceLookup | null | undefined;
    if (!businessId || typeof client?.business?.findUnique !== 'function') {
      return 'NON_PHI_PRACTICE';
    }
    try {
      const row = await client.business.findUnique({
        where: { id: businessId },
        select: { archetype: true, complianceData: true },
      });
      if (!row) return 'NON_PHI_PRACTICE';
      const meta =
        row.complianceData && typeof row.complianceData === 'object' && !Array.isArray(row.complianceData)
          ? (row.complianceData as Record<string, unknown>)
          : null;
      const explicit =
        meta?.complianceMode === 'NON_PHI_PRACTICE' || meta?.complianceMode === 'STANDARD'
          ? (meta.complianceMode as WorkspaceComplianceMode)
          : null;
      const packId =
        typeof meta?.archetypePackId === 'string'
          ? meta.archetypePackId
          : (row.archetype ?? null);
      return this.resolveComplianceMode(packId, explicit);
    } catch (err: unknown) {
      this.logger.warn(
        `[non-phi-guard] Business compliance lookup failed for ${businessId} (failing CLOSED to NON_PHI_PRACTICE): ${err instanceof Error ? err.message : String(err)}`,
      );
      return 'NON_PHI_PRACTICE';
    }
  }

  inspect(payload: unknown, mode: WorkspaceComplianceMode): NonPhiCheckResult {
    return scanForPhiViolation(payload, mode);
  }

  assertPayloadAllowed(
    payload: unknown,
    mode: WorkspaceComplianceMode,
    context?: { businessId?: string; surface?: string },
  ): void {
    const result = scanForPhiViolation(payload, mode);
    if (!result.allowed) {
      this.logger.warn(
        `[non-phi-guard] Refused clinical/PHI payload for biz=${context?.businessId ?? 'unknown'} surface=${context?.surface ?? 'unknown'} violations=${result.violations.length}`,
      );
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'NON_PHI_BOUNDARY_VIOLATION',
        message:
          'This workspace operates in Non-PHI mode and cannot store clinical diagnoses, audiograms, prescriptions, MRNs, or clinical chart notes.',
        violations: result.violations,
      });
    }
  }
}
