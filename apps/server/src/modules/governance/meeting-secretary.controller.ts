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
import { MeetingSecretaryService } from './meeting-secretary.service';
import type {
  FinalizeMeetingInput,
  MeetingTranscriptSegment,
  StartMeetingSessionInput,
} from './meeting-secretary.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function assertPlainBody(body: unknown, label: string): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(`${label} payload must be a JSON object`);
  }
  for (const key of Object.keys(body as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new BadRequestException(`${label} payload contains forbidden property`);
    }
  }
  return body as Record<string, unknown>;
}

/**
 * ── S3-E11 Meeting Secretary Controller ────────────────────────────────
 * Guarded REST surface for In-App Recording & Google Meet Auto-Ingestion,
 * resilient transcript chunking, Company-Secretary digestion, role-scoped
 * stakeholder briefings, and immutable minute finalization.
 * ───────────────────────────────────────────────────────────────────────
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('governance/meetings')
export class MeetingSecretaryController {
  constructor(
    @Inject(MeetingSecretaryService)
    private readonly service: MeetingSecretaryService,
  ) {}

  @Get('businesses/:businessId')
  @RequireModuleScope('settings', 'read')
  @RateLimit(60, 60_000)
  async listMeetings(@Param('businessId') businessId: string) {
    const data = await this.service.listMeetings(businessId);
    return { success: true, data };
  }

  @Get('businesses/:businessId/:meetingId')
  @RequireModuleScope('settings', 'read')
  @RateLimit(60, 60_000)
  async getMeeting(
    @Param('businessId') businessId: string,
    @Param('meetingId') meetingId: string,
  ) {
    const data = await this.service.getMeeting(businessId, meetingId);
    return { success: true, data };
  }

  @Get('businesses/:businessId/:meetingId/briefings')
  @RequireModuleScope('settings', 'read')
  @RateLimit(60, 60_000)
  async getBriefings(
    @Param('businessId') businessId: string,
    @Param('meetingId') meetingId: string,
  ) {
    const data = await this.service.buildStakeholderBriefings(
      businessId,
      meetingId,
    );
    return { success: true, data };
  }

  @Post('businesses/:businessId/sessions')
  @RequireModuleScope('settings', 'write')
  @RateLimit(30, 60_000)
  async startSession(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Meeting session');
    const data = await this.service.startRecordingSession(
      businessId,
      actorId,
      payload as unknown as StartMeetingSessionInput,
    );
    return { success: true, data };
  }

  @Post('businesses/:businessId/:meetingId/segments')
  @RequireModuleScope('settings', 'write')
  @RateLimit(120, 60_000)
  async appendSegments(
    @Param('businessId') businessId: string,
    @Param('meetingId') meetingId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Transcript segments');
    if (!Array.isArray(payload.segments)) {
      throw new BadRequestException('segments must be an array');
    }
    const data = await this.service.appendTranscriptSegments(
      businessId,
      actorId,
      meetingId,
      payload.segments as MeetingTranscriptSegment[],
    );
    return { success: true, data };
  }

  @Post('businesses/:businessId/:meetingId/digest')
  @RequireModuleScope('settings', 'write')
  @RateLimit(30, 60_000)
  async digestMeeting(
    @Param('businessId') businessId: string,
    @Param('meetingId') meetingId: string,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const data = await this.service.digestMeeting(businessId, actorId, meetingId);
    return { success: true, data };
  }

  @Post('businesses/:businessId/:meetingId/finalize')
  @RequireModuleScope('settings', 'admin')
  @RateLimit(20, 60_000)
  async finalizeMeeting(
    @Param('businessId') businessId: string,
    @Param('meetingId') meetingId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Finalize meeting');
    const data = await this.service.finalizeAndDistribute(
      businessId,
      actorId,
      meetingId,
      payload as unknown as FinalizeMeetingInput,
    );
    return { success: true, data };
  }
}
