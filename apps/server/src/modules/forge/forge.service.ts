import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  buildForgePromotionReceipt,
  canonicalJsonSerialize,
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

export function signForgePromotionReceipt(
  receipt: ForgePromotionReceipt,
  secret: string,
): string {
  const payload = canonicalJsonSerialize({
    schema: receipt.schema,
    moduleName: receipt.moduleName,
    tableName: receipt.tableName,
    mode: receipt.mode,
    complianceMode: receipt.complianceMode,
    commitSha: receipt.commitSha,
    emittedAt: receipt.emittedAt,
    gatesVerified: receipt.gatesVerified,
    negativeControlsExecuted: receipt.negativeControlsExecuted,
  });
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyForgePromotionReceipt(
  receipt: ForgePromotionReceipt,
  signatureHex: string,
  secret: string,
): boolean {
  if (!secret || !/^[0-9a-f]{64}$/i.test(signatureHex)) return false;
  const expected = signForgePromotionReceipt(receipt, secret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signatureHex.toLowerCase(), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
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

    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { complianceData: true },
    });
    const prevMeta = asPlainObject(biz?.complianceData);
    const existing = Array.isArray(prevMeta.forgeBlueprints)
      ? (prevMeta.forgeBlueprints as SavedForgeBlueprintRecord[])
      : [];

    const record: SavedForgeBlueprintRecord = {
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
      ...existing.filter((item) => item.moduleName !== record.moduleName),
      record,
    ];

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        complianceData: {
          ...prevMeta,
          forgeBlueprints: nextList,
        } as never,
      },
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
    attestationSignature: string | null;
  }> {
    const compiled = await this.compile(businessId, blueprint);

    // Wave 4 (anti-spoofed gate attestation): validate gate step integrity so
    // duplicate gate IDs, non-zero exit codes claiming passed=true, or malformed
    // commit SHAs can never mint a promotion receipt.
    const seenGates = new Set<string>();
    const sanitizedGateResults: ForgeGateStepResult[] = [];
    for (const step of gateResults) {
      if (!step || typeof step.gateId !== 'string' || seenGates.has(step.gateId)) {
        continue;
      }
      seenGates.add(step.gateId);
      const exitCode = Number.isInteger(step.exitCode) ? step.exitCode : 1;
      const durationMs = Number.isFinite(step.durationMs) && step.durationMs >= 0 ? step.durationMs : 0;
      const passed = step.passed === true && exitCode === 0;
      sanitizedGateResults.push({ ...step, passed, exitCode, durationMs });
    }

    const verdict = evaluateForgeGateRun(
      compiled.blueprint,
      sanitizedGateResults,
      negativeControlsExecuted,
    );
    const repairBudget = evaluateForgeRepairBudget(compiled.blueprint, spend);
    const validCommitSha =
      typeof commitSha === 'string' && /^[0-9a-f]{7,40}$/i.test(commitSha.trim())
        ? commitSha.trim()
        : undefined;
    const promotionReceipt =
      verdict.admitted && validCommitSha && repairBudget.decision !== 'HALT_BUDGET_EXCEEDED'
        ? buildForgePromotionReceipt(compiled, verdict, validCommitSha)
        : null;
    const signingSecret = (
      process.env.FORGE_RECEIPT_HMAC_SECRET ||
      process.env.ADMIN_JWT_SECRET ||
      ''
    ).trim();
    const attestationSignature =
      promotionReceipt && signingSecret
        ? signForgePromotionReceipt(promotionReceipt, signingSecret)
        : null;
    return { verdict, repairBudget, promotionReceipt, attestationSignature };
  }
}
