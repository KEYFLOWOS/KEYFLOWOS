import {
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
import type { AuthorityEvaluationInput, AuthorityMatrixPolicy } from './authority-matrix.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id;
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

  @Post('evaluate')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async evaluate(
    @Param('businessId') businessId: string,
    @Body() body: Omit<AuthorityEvaluationInput, 'requesterId'> & { requesterId?: string },
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    return this.authorityMatrix.evaluateRequest(businessId, {
      requesterId: body.requesterId?.trim() || actorId,
      requestType: body.requestType,
      payload: body.payload,
      steps: Array.isArray(body.steps) ? body.steps : [],
    });
  }
}
