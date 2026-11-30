import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  ModuleScopeGuard,
  RequireModuleScope,
} from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { CognitiveKernelsService } from './cognitive-kernels.service';
import type {
  AdmitEvolutionProposalInput,
  AttachIndependentEvidenceInput,
  EvaluateCognitiveCycleInput,
  KeyIdentityScope,
  RecordCycleExecutionInput,
  RecordScopedMemoryInput,
  SubmitEvolutionProposalInput,
  VerifyCycleOutcomeInput,
} from './cognitive-kernels.types';

type PrincipalRequest = ExpressRequest & {
  user?: { id?: string; role?: string };
  businessMembership?: { role?: string };
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CANONICAL_ROLES = new Set([
  'OWNER',
  'ADMIN',
  'MANAGER',
  'STAFF',
  'VIEWER',
  'SUPER_ADMIN',
]);

function hasForbiddenKeysDeep(value: unknown, depth = 0): boolean {
  if (depth > 12) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenKeysDeep(item, depth + 1)) return true;
    }
    return false;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return true;
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      if (
        hasForbiddenKeysDeep((value as Record<string, unknown>)[key], depth + 1)
      ) {
        return true;
      }
    }
  }
  return false;
}

function assertCleanBody(body: unknown): Record<string, unknown> {
  if (
    body === null ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    hasForbiddenKeysDeep(body)
  ) {
    throw new BadRequestException('Invalid request body');
  }
  return body as Record<string, unknown>;
}

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

function actorRoleOf(req: PrincipalRequest | undefined): string {
  const candidates = [req?.businessMembership?.role, req?.user?.role];
  for (const raw of candidates) {
    if (typeof raw === 'string') {
      const normalized = raw.trim().toUpperCase();
      if (CANONICAL_ROLES.has(normalized)) return normalized;
    }
  }
  return 'STAFF';
}

@Controller('governance/businesses/:businessId/cognitive-kernels')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
export class CognitiveKernelsController {
  constructor(
    @Inject(CognitiveKernelsService)
    private readonly kernels: CognitiveKernelsService,
  ) {}

  @Post('memory')
  @RequireModuleScope('ai', 'write')
  @RateLimit(60, 60_000)
  async recordMemory(
    @Param('businessId') businessId: string,
    @Body() body: Omit<RecordScopedMemoryInput, 'actorId'>,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.recordScopedMemory(businessId, {
      ...(clean as unknown as Omit<RecordScopedMemoryInput, 'actorId'>),
      actorId,
    });
  }

  @Get('memory')
  @RequireModuleScope('ai', 'read')
  @RateLimit(120, 60_000)
  async queryMemory(
    @Param('businessId') businessId: string,
    @Query('scopeType') scopeType: string,
    @Query('scopeId') scopeId: string,
    @Query('keyPrefix') keyPrefix: string | undefined,
    @Request() req: PrincipalRequest,
  ) {
    const requesterId = actorOf(req);
    return this.kernels.queryScopedMemory(businessId, {
      requesterId,
      scopeType: scopeType as KeyIdentityScope,
      scopeId,
      keyPrefix,
    });
  }

  @Post('cycles/evaluate')
  @RequireModuleScope('ai', 'write')
  @RateLimit(60, 60_000)
  async evaluateCycle(
    @Param('businessId') businessId: string,
    @Body() body: Omit<EvaluateCognitiveCycleInput, 'actorId' | 'actorRole'>,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const actorRole = actorRoleOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.evaluateCognitiveCycle(businessId, {
      ...(clean as unknown as Omit<
        EvaluateCognitiveCycleInput,
        'actorId' | 'actorRole'
      >),
      actorId,
      actorRole,
    });
  }

  @Post('cycles/:cycleId/execute')
  @RequireModuleScope('ai', 'write')
  @RateLimit(60, 60_000)
  async recordExecution(
    @Param('businessId') businessId: string,
    @Param('cycleId') cycleId: string,
    @Body() body: Omit<RecordCycleExecutionInput, 'actorId'>,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.recordCycleExecution(businessId, cycleId, {
      ...(clean as unknown as Omit<RecordCycleExecutionInput, 'actorId'>),
      actorId,
    });
  }

  @Post('cycles/:cycleId/verify')
  @RequireModuleScope('ai', 'write')
  @RateLimit(60, 60_000)
  async verifyOutcome(
    @Param('businessId') businessId: string,
    @Param('cycleId') cycleId: string,
    @Body() body: Omit<VerifyCycleOutcomeInput, 'verifierId'>,
    @Request() req: PrincipalRequest,
  ) {
    const verifierId = actorOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.verifyCycleOutcome(businessId, cycleId, {
      ...(clean as unknown as Omit<VerifyCycleOutcomeInput, 'verifierId'>),
      verifierId,
    });
  }

  @Post('proposals')
  @RequireModuleScope('ai', 'write')
  @RateLimit(30, 60_000)
  async submitProposal(
    @Param('businessId') businessId: string,
    @Body() body: Omit<SubmitEvolutionProposalInput, 'proposerId'>,
    @Request() req: PrincipalRequest,
  ) {
    const proposerId = actorOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.submitEvolutionProposal(businessId, {
      ...(clean as unknown as Omit<SubmitEvolutionProposalInput, 'proposerId'>),
      proposerId,
    });
  }

  @Post('proposals/:proposalId/evidence')
  @RequireModuleScope('ai', 'write')
  @RateLimit(30, 60_000)
  async attachEvidence(
    @Param('businessId') businessId: string,
    @Param('proposalId') proposalId: string,
    @Body() body: Omit<AttachIndependentEvidenceInput, 'verifierId'>,
    @Request() req: PrincipalRequest,
  ) {
    const verifierId = actorOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.attachIndependentEvidence(businessId, proposalId, {
      ...(clean as unknown as Omit<
        AttachIndependentEvidenceInput,
        'verifierId'
      >),
      verifierId,
    });
  }

  @Post('proposals/:proposalId/admit')
  @RequireModuleScope('ai', 'admin')
  @RateLimit(20, 60_000)
  async admitProposal(
    @Param('businessId') businessId: string,
    @Param('proposalId') proposalId: string,
    @Body() body: Omit<AdmitEvolutionProposalInput, 'admitterId' | 'actorRole'>,
    @Request() req: PrincipalRequest,
  ) {
    const admitterId = actorOf(req);
    const actorRole = actorRoleOf(req);
    const clean = assertCleanBody(body);
    return this.kernels.admitEvolutionProposal(businessId, proposalId, {
      ...(clean as unknown as Omit<
        AdmitEvolutionProposalInput,
        'admitterId' | 'actorRole'
      >),
      admitterId,
      actorRole,
    });
  }

  @Get('mission-acceptance')
  @RequireModuleScope('ai', 'read')
  @RateLimit(60, 60_000)
  async getMissionAcceptanceSuite(
    @Param('businessId') businessId: string,
    @Request() req: PrincipalRequest,
  ) {
    actorOf(req);
    return this.kernels.evaluateMissionAcceptanceSuite(businessId);
  }
}
