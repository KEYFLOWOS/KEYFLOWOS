import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import type { Request } from 'express';
import type {
  IndependentReviewReceipt,
  LivingMemorySourceClass,
  SelfModelStateKind,
} from '@keyflow/shared';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { AdminGuard, isAdminSignIn, type AdminRequestLike } from '../../../core/auth/admin.guard';
import { KeySelfModelService } from './key-self-model.service';
import { KeyGenesisSustainedLoopService } from './key-genesis-sustained-loop.service';
import { LivingMemoryRuntimeService } from './living-memory-runtime.service';
import { ConstitutionalRuntimeProbeService } from './constitutional-runtime-probe.service';
import { ConstitutionalAuditListenerService } from './constitutional-audit-listener.service';

export class DiscoverSelfModelDto {
  @IsOptional()
  @IsString()
  commitSha?: string;
}

export class PromoteSelfModelProposalDto {
  @IsString()
  receiptId!: string;

  @IsString()
  authorId!: string;

  @IsString()
  reviewerId!: string;

  @IsString()
  commitSha!: string;

  @IsIn(['CONFIRMED', 'CHANGES_REQUESTED', 'REJECTED'])
  verdict!: 'CONFIRMED' | 'CHANGES_REQUESTED' | 'REJECTED';

  @IsString()
  reviewedAt!: string;

  @IsString()
  evidenceUri!: string;

  @IsBoolean()
  ciGreen!: boolean;

  @IsOptional()
  @IsIn(['HMAC_SHA256', 'GITHUB_API', 'UNSIGNED'])
  attestationMethod?: 'HMAC_SHA256' | 'GITHUB_API' | 'UNSIGNED';

  @IsOptional()
  @IsString()
  signature?: string;
}

function resolveTrustedServerCommitContext(explicitCommitSha?: string): {
  commitSha?: string;
  deployedCommitSha: string | null;
  ciVerdictCommitSha: string | null;
  ciGreen: boolean;
} {
  const serverCommit = (
    process.env.GIT_COMMIT_SHA ??
    process.env.NEXT_PUBLIC_GIT_SHA ??
    explicitCommitSha ??
    ''
  ).trim();
  const deployedCommitSha = (
    process.env.VERIFIED_DEPLOYED_COMMIT_SHA ??
    process.env.DEPLOYED_COMMIT_SHA ??
    ''
  ).trim() || null;
  const ciVerdictCommitSha = (process.env.VERIFIED_CI_COMMIT_SHA ?? '').trim() || null;
  const ciGreen = process.env.VERIFIED_CI_GREEN === 'true' && Boolean(ciVerdictCommitSha);
  return {
    commitSha: serverCommit || undefined,
    deployedCommitSha,
    ciVerdictCommitSha,
    ciGreen,
  };
}

// Keep UseGuards strictly below Controller for public-surface.spec.ts and D-291.
@Controller('api/cognition')
@UseGuards(AuthGuard, AdminGuard)
export class KeyGenesisCognitionController {
  constructor(
    @Inject(KeySelfModelService) private readonly selfModel: KeySelfModelService,
    @Optional()
    @Inject(KeyGenesisSustainedLoopService)
    private readonly sustainedLoop?: KeyGenesisSustainedLoopService,
    @Optional()
    @Inject(LivingMemoryRuntimeService)
    private readonly livingMemory?: LivingMemoryRuntimeService,
    @Optional()
    @Inject(ConstitutionalRuntimeProbeService)
    private readonly runtimeProbes?: ConstitutionalRuntimeProbeService,
    @Optional()
    @Inject(ConstitutionalAuditListenerService)
    private readonly auditListener?: ConstitutionalAuditListenerService,
  ) {}

  private assertSuperAdmin(req: Request): string {
    const r = req as unknown as AdminRequestLike;
    if (!r.user || r.user.role !== 'SUPER_ADMIN' || !isAdminSignIn(r)) {
      throw new ForbiddenException('Super admin access required');
    }
    return r.user.id ?? 'super-admin';
  }

  @Get('self-model/current')
  async getCurrent(@Req() req: Request) {
    this.assertSuperAdmin(req);
    const snapshot = await this.selfModel.getCurrent('PLATFORM', null);
    return {
      status: snapshot ? 'AVAILABLE' : 'UNINITIALIZED',
      snapshot,
      sustainedHeartbeat: this.sustainedLoop ? this.sustainedLoop.getHeartbeatStatus() : null,
      livingMemory: this.livingMemory ? this.livingMemory.getStatus() : null,
    };
  }

  @Get('living-memory')
  getLivingMemory(@Req() req: Request) {
    this.assertSuperAdmin(req);
    if (!this.livingMemory) {
      return {
        available: false,
        graphHash: null,
        generatedAtUtc: null,
        scannedRuntimeSourceFiles: 0,
        verification: null,
        bySourceClass: null,
        byGrade: null,
        paperGreenViolationIds: [],
        error: 'LIVING_MEMORY_SERVICE_UNAVAILABLE',
      };
    }
    return this.livingMemory.getStatus();
  }

  @Get('living-memory/obligations')
  getLivingMemoryObligations(
    @Req() req: Request,
    @Query('sourceClass') sourceClass?: LivingMemorySourceClass,
    @Query('limit') limitRaw?: string,
  ) {
    this.assertSuperAdmin(req);
    if (!this.livingMemory) {
      return { available: false, totalOpen: 0, items: [] };
    }
    const parsedLimit = limitRaw ? Number.parseInt(limitRaw, 10) : 50;
    return this.livingMemory.listOpenObligations({
      sourceClass,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : 50,
    });
  }

  @Get('self-model/history')
  async getHistory(
    @Req() req: Request,
    @Query('limit') limitRaw?: string,
    @Query('validAt') validAt?: string,
    @Query('asOfRecordedAt') asOfRecordedAt?: string,
    @Query('stateKind') stateKind?: SelfModelStateKind,
  ) {
    this.assertSuperAdmin(req);
    if (validAt || asOfRecordedAt || stateKind) {
      const snapshots = await this.selfModel.queryAsOf({
        scope: 'PLATFORM',
        validAt,
        asOfRecordedAt,
        stateKind,
      });
      return { count: snapshots.length, snapshots };
    }
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 20;
    const snapshots = await this.selfModel.getHistory(
      'PLATFORM',
      null,
      Number.isFinite(limit) ? limit : 20,
    );
    return { count: snapshots.length, snapshots };
  }

  @Get('self-model/diff')
  async diff(
    @Req() req: Request,
    @Query('fromId') fromId?: string,
    @Query('toId') toId?: string,
  ) {
    this.assertSuperAdmin(req);
    if (!fromId || !toId) {
      throw new BadRequestException('Both fromId and toId query parameters are required');
    }
    return this.selfModel.diffSnapshots(fromId, toId);
  }

  @Get('self-model/epistemic')
  async getEpistemic(@Req() req: Request) {
    this.assertSuperAdmin(req);
    const current = await this.selfModel.getCurrent('PLATFORM', null);
    if (!current) {
      return { status: 'UNINITIALIZED', claims: [], conflicts: [], unknowns: [] };
    }
    const conflicts = current.epistemicClaims.filter((c) => c.truthValue === 'CONFLICT');
    const unknowns = current.epistemicClaims.filter((c) => c.truthValue === 'UNKNOWN');
    return {
      status: 'AVAILABLE',
      snapshotId: current.id,
      contentHash: current.contentHash,
      totalClaims: current.epistemicClaims.length,
      conflictCount: conflicts.length,
      unknownCount: unknowns.length,
      conflicts,
      unknowns,
      claims: current.epistemicClaims,
    };
  }

  /**
   * LC-NO-FALSE-GREEN: Never trusts caller-supplied ?ciGreen=true, ?deployedCommitSha,
   * or ?ciVerdictCommitSha query parameters. All commit SHAs, CI attestation, and live
   * cryptographically signed runtime probes are derived strictly server-side.
   */
  @Get('constitution')
  async getConstitution(@Req() req: Request) {
    this.assertSuperAdmin(req);
    const trusted = resolveTrustedServerCommitContext();
    return this.selfModel.getConstitutionalMatrix({
      commitSha: trusted.commitSha,
      deployedCommitSha: trusted.deployedCommitSha,
      ciVerdictCommitSha: trusted.ciVerdictCommitSha,
      ciGreen: trusted.ciGreen,
    });
  }

  /**
   * Returns live cryptographically signed constitutional runtime probes + hash-chained
   * governance audit listener telemetry.
   */
  @Get('runtime-probes')
  async getRuntimeProbes(@Req() req: Request) {
    this.assertSuperAdmin(req);
    const trusted = resolveTrustedServerCommitContext();
    const matrix = this.selfModel.getConstitutionalMatrix({
      commitSha: trusted.commitSha,
      deployedCommitSha: trusted.deployedCommitSha,
      ciVerdictCommitSha: trusted.ciVerdictCommitSha,
      ciGreen: trusted.ciGreen,
    });
    return {
      activeCommitSha: matrix.activeCommitSha,
      measuredAt: matrix.measuredAt,
      signingKeySource: this.runtimeProbes?.getSigningKeySource() ?? 'UNAVAILABLE',
      probeReceipts: matrix.runtimeProbeReceipts ?? [],
      mechanismCoverage: matrix.mechanismCoverage ?? null,
      governanceAudit: this.auditListener ? this.auditListener.getAuditSummary() : null,
    };
  }

  @Post('self-model/discover')
  async discover(@Req() req: Request, @Body() body: DiscoverSelfModelDto) {
    const actorId = this.assertSuperAdmin(req);
    const trusted = resolveTrustedServerCommitContext(body?.commitSha);
    return this.selfModel.discoverAndPersist({
      scope: 'PLATFORM',
      commitSha: trusted.commitSha,
      deployedCommitSha: trusted.deployedCommitSha,
      ciVerdictCommitSha: trusted.ciVerdictCommitSha,
      ciGreen: trusted.ciGreen,
      createdBy: actorId,
    });
  }

  @Post('self-model/proposals/:proposalId/promote')
  async promote(
    @Req() req: Request,
    @Param('proposalId') proposalId: string,
    @Body() body: PromoteSelfModelProposalDto,
  ) {
    this.assertSuperAdmin(req);
    const receipt: IndependentReviewReceipt = {
      receiptId: body.receiptId,
      authorId: body.authorId,
      reviewerId: body.reviewerId,
      commitSha: body.commitSha,
      verdict: body.verdict,
      reviewedAt: body.reviewedAt,
      evidenceUri: body.evidenceUri,
      ciGreen: body.ciGreen,
      attestationMethod: body.attestationMethod,
      signature: body.signature,
    };
    return this.selfModel.promoteVerifiedProposal(proposalId, receipt, {
      requireSignature: true,
    });
  }
}
