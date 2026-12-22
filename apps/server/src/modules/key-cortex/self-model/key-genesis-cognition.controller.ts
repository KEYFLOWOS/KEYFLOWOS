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
import { IsBoolean, IsOptional, IsString } from 'class-validator';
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

export class DiscoverSelfModelDto {
  @IsOptional()
  @IsString()
  commitSha?: string;

  @IsOptional()
  @IsString()
  deployedCommitSha?: string;

  @IsOptional()
  @IsString()
  ciVerdictCommitSha?: string;

  @IsOptional()
  @IsBoolean()
  ciGreen?: boolean;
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

  @IsString()
  verdict!: 'CONFIRMED' | 'CHANGES_REQUESTED' | 'REJECTED';

  @IsString()
  reviewedAt!: string;

  @IsString()
  evidenceUri!: string;

  @IsBoolean()
  ciGreen!: boolean;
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

  @Get('constitution')
  async getConstitution(
    @Req() req: Request,
    @Query('commitSha') commitSha?: string,
    @Query('deployedCommitSha') deployedCommitSha?: string,
    @Query('ciVerdictCommitSha') ciVerdictCommitSha?: string,
    @Query('ciGreen') ciGreenRaw?: string,
  ) {
    this.assertSuperAdmin(req);
    return this.selfModel.getConstitutionalMatrix({
      commitSha,
      deployedCommitSha: deployedCommitSha ?? null,
      ciVerdictCommitSha: ciVerdictCommitSha ?? null,
      ciGreen: ciGreenRaw === 'true',
    });
  }

  @Post('self-model/discover')
  async discover(@Req() req: Request, @Body() body: DiscoverSelfModelDto) {
    const actorId = this.assertSuperAdmin(req);
    return this.selfModel.discoverAndPersist({
      scope: 'PLATFORM',
      commitSha: body?.commitSha,
      deployedCommitSha: body?.deployedCommitSha ?? null,
      ciVerdictCommitSha: body?.ciVerdictCommitSha ?? null,
      ciGreen: body?.ciGreen ?? false,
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
    };
    return this.selfModel.promoteVerifiedProposal(proposalId, receipt);
  }
}
