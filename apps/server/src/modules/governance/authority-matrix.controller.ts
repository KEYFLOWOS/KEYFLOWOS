import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { AuthorityMatrixService } from './authority-matrix.service';
import type {
  AuthorityEvaluationInput,
  AuthorityMatrixPolicy,
  ConfirmAuthorityPolicyInput,
} from './authority-matrix.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

@Controller('governance/businesses/:businessId/authority-matrix')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
export class AuthorityMatrixController {
  constructor(
    @Inject(AuthorityMatrixService) private readonly authorityMatrix: AuthorityMatrixService,
  ) {}

  @Get()
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async getPolicy(@Param('businessId') businessId: string) {
    return this.authorityMatrix.getPolicy(businessId);
  }

  @Put()
  @RequireModuleScope('settings', 'admin')
  @RateLimit(20, 60_000)
  async upsertPolicy(
    @Param('businessId') businessId: string,
    @Body() body: AuthorityMatrixPolicy,
    @Request() req: PrincipalRequest,
  ) {
    return this.authorityMatrix.upsertPolicy(businessId, actorOf(req), body);
  }

  @Post('confirm')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(20, 60_000)
  async confirmPolicy(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    if (body !== undefined && body !== null && (typeof body !== 'object' || Array.isArray(body))) {
      throw new BadRequestException('Confirm policy body must be a JSON object when provided');
    }
    const raw = (body ?? {}) as Record<string, unknown>;
    const options: ConfirmAuthorityPolicyInput = {};
    if (raw.activate !== undefined) {
      if (typeof raw.activate !== 'boolean') {
        throw new BadRequestException('activate must be a boolean');
      }
      options.activate = raw.activate;
    }
    if (raw.effectiveFrom !== undefined && raw.effectiveFrom !== null) {
      if (typeof raw.effectiveFrom !== 'string' || raw.effectiveFrom.trim().length === 0) {
        throw new BadRequestException('effectiveFrom must be a non-empty ISO timestamp string');
      }
      options.effectiveFrom = raw.effectiveFrom.trim();
    }
    if (raw.optOutAuthorityGrant !== undefined) {
      if (typeof raw.optOutAuthorityGrant !== 'boolean') {
        throw new BadRequestException('optOutAuthorityGrant must be a boolean');
      }
      options.optOutAuthorityGrant = raw.optOutAuthorityGrant;
    }
    return this.authorityMatrix.confirmPolicy(businessId, actorId, options);
  }

  @Post('evaluate')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async evaluate(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    // Bind requesterId strictly to the authenticated actor so read-only callers
    // cannot enumerate another user's rolling cumulative spend history.
    const actorId = actorOf(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Evaluation body must be a JSON object');
    }
    const input = body as Partial<AuthorityEvaluationInput>;
    if (typeof input.requestType !== 'string' || input.requestType.trim().length === 0) {
      throw new BadRequestException('requestType must be a non-empty string');
    }
    if (
      input.payload !== undefined &&
      (typeof input.payload !== 'object' || input.payload === null || Array.isArray(input.payload))
    ) {
      throw new BadRequestException('payload must be a JSON object when provided');
    }
    return this.authorityMatrix.evaluateRequest(businessId, {
      requesterId: actorId,
      requestType: input.requestType.trim(),
      payload: input.payload,
      steps: Array.isArray(input.steps) ? input.steps : [],
    });
  }
}
