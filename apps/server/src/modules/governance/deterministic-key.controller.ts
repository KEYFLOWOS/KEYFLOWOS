import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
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
import { DeterministicKeyService } from './deterministic-key.service';
import type {
  AdvanceObjectiveInput,
  BuildDeliverableArtifactInput,
  CreateAndScoreMicroDrillInput,
  CreateObjectiveInput,
  EvaluateCapabilityActionInput,
  EvaluateSuccessEquationInput,
  RegisterScheduledWatcherInput,
} from './deterministic-key.types';

type PrincipalRequest = ExpressRequest & {
  user?: { id?: string; role?: string };
  businessMembership?: { role?: string };
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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
      if (hasForbiddenKeysDeep((value as Record<string, unknown>)[key], depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

const CANONICAL_ROLES = new Set([
  'OWNER',
  'ADMIN',
  'MANAGER',
  'STAFF',
  'VIEWER',
  'SUPER_ADMIN',
]);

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

function assertPlainBody(body: unknown, label: string): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(`${label} payload must be a JSON object`);
  }
  if (hasForbiddenKeysDeep(body)) {
    throw new BadRequestException(`${label} payload contains forbidden or non-plain keys`);
  }
  return body as Record<string, unknown>;
}

@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('governance/businesses/:businessId/deterministic-key')
export class DeterministicKeyController {
  constructor(
    @Inject(DeterministicKeyService)
    private readonly service: DeterministicKeyService,
  ) {}

  @Post('success-equations/evaluate')
  @RequireModuleScope('ai', 'read')
  @RateLimit(60, 60_000)
  async evaluateSuccessEquation(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(
      body,
      'Success equation',
    ) as unknown as EvaluateSuccessEquationInput;
    const data = await this.service.evaluateSuccessEquation(businessId, payload);
    return { success: true, data };
  }

  @Get('objectives')
  @RequireModuleScope('ai', 'read')
  @RateLimit(60, 60_000)
  async listObjectives(@Param('businessId') businessId: string) {
    const data = await this.service.listObjectives(businessId);
    return { success: true, data };
  }

  @Post('objectives')
  @RequireModuleScope('ai', 'write')
  @RateLimit(30, 60_000)
  async createObjective(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Objective') as unknown as CreateObjectiveInput;
    const data = await this.service.createObjective(businessId, actorId, payload);
    return { success: true, data };
  }

  @Post('objectives/:objectiveId/advance')
  @RequireModuleScope('ai', 'write')
  @RateLimit(30, 60_000)
  async advanceObjective(
    @Param('businessId') businessId: string,
    @Param('objectiveId') objectiveId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Objective advance');
    // Never trust caller-forged third-party approvedBy over HTTP: bind to authenticated principal when EXECUTED
    const sanitized: AdvanceObjectiveInput = {
      status: payload.status as AdvanceObjectiveInput['status'],
      nextStep: payload.nextStep as string,
      ...(payload.newFacts !== undefined
        ? { newFacts: payload.newFacts as AdvanceObjectiveInput['newFacts'] }
        : {}),
      ...(payload.openBlockers !== undefined
        ? { openBlockers: payload.openBlockers as string[] }
        : {}),
      ...(payload.status === 'EXECUTED' ? { approvedBy: actorId } : {}),
    };
    const data = await this.service.advanceObjective(
      businessId,
      actorId,
      objectiveId,
      sanitized,
    );
    return { success: true, data };
  }

  @Post('artifacts')
  @RequireModuleScope('ai', 'write')
  @RateLimit(20, 60_000)
  async buildArtifact(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(
      body,
      'Deliverable artifact',
    ) as unknown as BuildDeliverableArtifactInput;
    const data = await this.service.buildDeliverableArtifact(businessId, actorId, payload);
    return { success: true, data };
  }

  @Post('watchers')
  @RequireModuleScope('ai', 'write')
  @RateLimit(20, 60_000)
  async registerWatcher(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(
      body,
      'Scheduled watcher',
    ) as unknown as RegisterScheduledWatcherInput;
    const data = await this.service.registerScheduledWatcher(businessId, actorId, payload);
    return { success: true, data };
  }

  @Post('capability/evaluate')
  @RequireModuleScope('ai', 'read')
  @RateLimit(60, 60_000)
  async evaluateCapability(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const actorRole = actorRoleOf(req);
    const payload = assertPlainBody(body, 'Capability evaluation');
    const data = await this.service.evaluateCapabilityAction(businessId, {
      ...(payload as unknown as EvaluateCapabilityActionInput),
      actorId,
      actorRole,
    });
    return { success: true, data };
  }

  @Post('micro-drills')
  @RequireModuleScope('ai', 'write')
  @RateLimit(30, 60_000)
  async createAndScoreMicroDrill(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(
      body,
      'Micro-drill',
    ) as unknown as CreateAndScoreMicroDrillInput;
    const data = await this.service.createAndScoreMicroDrill(businessId, actorId, payload);
    return { success: true, data };
  }
}
