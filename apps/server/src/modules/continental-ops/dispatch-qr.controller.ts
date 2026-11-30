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
import { DispatchQrService } from './dispatch-qr.service';
import type {
  CompleteDispatchJobInput,
  CreateDispatchJobInput,
  CreateQrCampaignInput,
  MarkIncompleteAndRescheduleInput,
  SubmitQrBookingInput,
  UpsertCrewMemberInput,
  UpsertLocationInput,
} from './dispatch-qr.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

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

function assertPlainBody(body: unknown, label: string): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(`${label} payload must be a JSON object`);
  }
  if (hasForbiddenKeysDeep(body)) {
    throw new BadRequestException(`${label} payload contains forbidden or non-plain keys`);
  }
  return body as Record<string, unknown>;
}

function optionalSingleQueryString(raw: unknown, label: string): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${label} query parameter must be a single string`);
  }
  return raw;
}

@Controller('continental-ops/businesses/:businessId/dispatch')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class DispatchQrController {
  constructor(
    @Inject(DispatchQrService)
    private readonly dispatchQr: DispatchQrService,
  ) {}

  @Get('board')
  @RequireModuleScope('bookings', 'read')
  @UseGuards(RateLimitGuard)
  @RateLimit(120, 60_000)
  getDispatchBoard(
    @Param('businessId') businessId: string,
    @Query('serviceDate') serviceDate?: unknown,
    @Query('locationId') locationId?: unknown,
  ) {
    const cleanDate = optionalSingleQueryString(serviceDate, 'serviceDate');
    const cleanLocation = optionalSingleQueryString(locationId, 'locationId');
    if (!cleanDate) {
      throw new BadRequestException('serviceDate query parameter (YYYY-MM-DD) is required');
    }
    return this.dispatchQr.getDispatchBoard(businessId, cleanDate, cleanLocation ?? null);
  }

  @Post('locations')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(60, 60_000)
  upsertLocation(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'location') as unknown as UpsertLocationInput;
    return this.dispatchQr.upsertLocation(businessId, payload);
  }

  @Post('crew')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(60, 60_000)
  upsertCrewMember(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'crewMember') as unknown as UpsertCrewMemberInput;
    return this.dispatchQr.upsertCrewMember(businessId, payload);
  }

  @Post('qr-campaigns')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(60, 60_000)
  createQrCampaign(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'qrCampaign') as unknown as CreateQrCampaignInput;
    return this.dispatchQr.createQrCampaign(businessId, payload);
  }

  @Post('qr-bookings')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(120, 60_000)
  submitQrBooking(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'qrBooking') as unknown as SubmitQrBookingInput;
    return this.dispatchQr.submitQrBooking(businessId, payload);
  }

  @Post('jobs')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(120, 60_000)
  createDispatchJob(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'dispatchJob') as unknown as CreateDispatchJobInput;
    return this.dispatchQr.createDispatchJob(businessId, payload);
  }

  @Post('jobs/:jobId/assign')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(120, 60_000)
  assignCrew(
    @Param('businessId') businessId: string,
    @Param('jobId') jobId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(body, 'assignCrew');
    return this.dispatchQr.assignCrew(businessId, jobId, payload.crewMemberId as string);
  }

  @Post('jobs/:jobId/complete')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(60, 60_000)
  recordProofAndComplete(
    @Param('businessId') businessId: string,
    @Param('jobId') jobId: string,
    @Request() req: PrincipalRequest,
    @Body() body: unknown,
  ) {
    const actorUserId = actorOf(req);
    const payload = assertPlainBody(body, 'completeJob') as unknown as CompleteDispatchJobInput;
    return this.dispatchQr.recordProofAndComplete(businessId, jobId, actorUserId, payload);
  }

  @Post('jobs/:jobId/incomplete')
  @RequireModuleScope('bookings', 'write')
  @UseGuards(RateLimitGuard)
  @RateLimit(60, 60_000)
  markIncompleteAndReschedule(
    @Param('businessId') businessId: string,
    @Param('jobId') jobId: string,
    @Body() body: unknown,
  ) {
    const payload = assertPlainBody(
      body,
      'incompleteReschedule',
    ) as unknown as MarkIncompleteAndRescheduleInput;
    return this.dispatchQr.markIncompleteAndReschedule(businessId, jobId, payload);
  }
}
