import { createHash } from 'node:crypto';
import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  buildForgePromotionReceipt,
  compileForgeBlueprint,
  evaluateForgeGateRun,
  evaluateForgeRepairBudget,
  listStarterForgeTemplates,
  validateForgeBlueprint,
  type ForgeBlueprint,
  type ForgeCompiledPlan,
  type ForgeGateEvaluationResult,
  type ForgeGateStepResult,
  type ForgePromotionReceipt,
  type ForgeRepairDecision,
  type ForgeRepairSpendState,
  type ForgeValidationResult,
} from '@keyflow/shared';
import { isBusinessOwnerMember, type OwnerActor } from '../../core/auth/business-owner';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessComplianceData } from '../../core/prisma/compliance-data';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

export interface SavedForgeBlueprintRecord {
  blueprintId: string;
  sha256: string;
  savedAt: string;
  moduleName: string;
  tableName: string;
  mode: ForgeBlueprint['mode'];
  complianceMode: ForgeBlueprint['complianceMode'];
  blueprint: ForgeBlueprint;
}

function asPlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * KEYFLOWOS Forge Service (LC-D59 Phase 1).
 *
 * Governs blueprint constitutional validation, E10-compatible deterministic compilation,
 * and SHA-256 fingerprinted persistence per business workspace.
 */
@Injectable()
export class ForgeService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhiBoundary: NonPhiBoundaryService,
  ) {}

  async assertForgeOwner(businessId: string, actor: OwnerActor): Promise<void> {
    if (!actor?.id) throw new UnauthorizedException('Authentication required');
    if (actor.role === 'SUPER_ADMIN') return;
    if (await isBusinessOwnerMember(this.prisma.client, businessId, actor.id)) return;
    throw new ForbiddenException({
      code: 'BUSINESS_PROFILE_OWNER_ONLY',
      message: 'Only the business owner can persist KEYFLOWOS Forge blueprints.',
    });
  }

  listTemplates(): ForgeBlueprint[] {
    return listStarterForgeTemplates();
  }

  async validate(businessId: string, blueprint: ForgeBlueprint): Promise<ForgeValidationResult> {
    const workspaceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      businessId,
    );
    const effectiveBlueprint: ForgeBlueprint =
      workspaceMode === 'NON_PHI_PRACTICE'
        ? { ...blueprint, complianceMode: 'NON_PHI_PRACTICE' }
        : blueprint;
    return validateForgeBlueprint(effectiveBlueprint);
  }

  async compile(businessId: string, blueprint: ForgeBlueprint): Promise<ForgeCompiledPlan> {
    const workspaceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      businessId,
    );
    const effectiveBlueprint: ForgeBlueprint =
      workspaceMode === 'NON_PHI_PRACTICE'
        ? { ...blueprint, complianceMode: 'NON_PHI_PRACTICE' }
        : blueprint;

    const validation = validateForgeBlueprint(effectiveBlueprint);
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'FORGE_CONSTITUTION_VIOLATION',
        message: 'Forge blueprint failed Living Constitution compile-time validation.',
        violations: validation.violations,
      });
    }
    return compileForgeBlueprint(effectiveBlueprint);
  }

  async listSavedBlueprints(businessId: string): Promise<SavedForgeBlueprintRecord[]> {
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { complianceData: true },
    });
    const meta = asPlainObject(biz?.complianceData);
    return Array.isArray(meta.forgeBlueprints)
      ? (meta.forgeBlueprints as SavedForgeBlueprintRecord[])
      : [];
  }

  async saveBlueprint(
    businessId: string,
    blueprint: ForgeBlueprint,
  ): Promise<{ record: SavedForgeBlueprintRecord; plan: ForgeCompiledPlan }> {
    const plan = await this.compile(businessId, blueprint);
    const canonical = JSON.stringify(plan.e10ModuleSpec);
    const sha256 = createHash('sha256').update(canonical).digest('hex');

    // ATLAS-E6 PRE-E6-1: read and write complianceData under the business row lock
    // (lockBusinessComplianceData), so a concurrent pack activation or capability
    // save is never undone by this write.
    const record = await this.prisma.client.$transaction(async (tx) => {
      const locked = await lockBusinessComplianceData(tx, businessId);
      const prevMeta = locked?.complianceData ?? {};
      const existing = Array.isArray(prevMeta.forgeBlueprints)
        ? (prevMeta.forgeBlueprints as SavedForgeBlueprintRecord[])
        : [];

      const saved: SavedForgeBlueprintRecord = {
        blueprintId: `forge-${plan.kebabName}-${sha256.slice(0, 8)}`,
        sha256,
        savedAt: new Date().toISOString(),
        moduleName: plan.blueprint.moduleName,
        tableName: plan.blueprint.tableName,
        mode: plan.blueprint.mode,
        complianceMode: plan.blueprint.complianceMode,
        blueprint: plan.blueprint,
      };

      const nextList = [
        ...existing.filter((item) => item.moduleName !== saved.moduleName),
        saved,
      ];

      await tx.business.update({
        where: { id: businessId },
        data: {
          complianceData: {
            ...prevMeta,
            forgeBlueprints: nextList,
          } as never,
        },
      });
      return saved;
    });

    return { record, plan };
  }

  async evaluateGates(
    businessId: string,
    blueprint: ForgeBlueprint,
    gateResults: readonly ForgeGateStepResult[],
    negativeControlsExecuted: number,
    spend: ForgeRepairSpendState,
    commitSha?: string,
  ): Promise<{
    verdict: ForgeGateEvaluationResult;
    repairBudget: ForgeRepairDecision;
    promotionReceipt: ForgePromotionReceipt | null;
  }> {
    const compiled = await this.compile(businessId, blueprint);
    const verdict = evaluateForgeGateRun(
      compiled.blueprint,
      gateResults,
      negativeControlsExecuted,
    );
    const repairBudget = evaluateForgeRepairBudget(compiled.blueprint, spend);
    const promotionReceipt =
      verdict.admitted && commitSha
        ? buildForgePromotionReceipt(compiled, verdict, commitSha)
        : null;
    return { verdict, repairBudget, promotionReceipt };
  }
}
