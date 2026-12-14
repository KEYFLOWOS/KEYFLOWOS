import { Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import {
  scanForPhiViolation,
  getIndustryArchetypePack,
  type WorkspaceComplianceMode,
  type NonPhiCheckResult,
} from '@keyflow/shared';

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

  resolveComplianceMode(archetypePackId?: string | null, explicitMode?: WorkspaceComplianceMode | null): WorkspaceComplianceMode {
    if (explicitMode === 'NON_PHI_PRACTICE' || explicitMode === 'STANDARD') {
      return explicitMode;
    }
    if (archetypePackId) {
      const pack = getIndustryArchetypePack(archetypePackId);
      if (pack) return pack.complianceMode;
    }
    return 'STANDARD';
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
