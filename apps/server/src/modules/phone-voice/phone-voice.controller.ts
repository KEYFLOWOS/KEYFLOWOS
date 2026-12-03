import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Optional,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import twilio from 'twilio';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { GuardedBusinessId } from '../../core/auth/request-business-id';
import { keyDisabled } from '../../core/config/env';
import { PrismaService } from '../../core/prisma/prisma.service';
import { REDIS_CLIENT } from '../../core/redis/redis.constants';
import { keyDisabledRefusal } from '../ai/model-gateway.service';
import { ContactAuditService } from '../crm/privacy/contact-audit.service';
import { safeBoundaryRefusalMessage } from '../key-autonomy/action-boundary/action-envelope';
import {
  ActionNotClearedError,
  KeyActionBoundaryService,
} from '../key-autonomy/action-boundary/key-action-boundary.service';
import { mintPhoneStreamToken, PHONE_STREAM_TOKEN_PARAM } from './phone-voice.service';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';

const STREAM_PATH = '/api/v1/cortex/phone/stream';
const INBOUND_PATH = '/api/v1/cortex/phone/inbound';
const E164_RE = /^\+[1-9]\d{6,14}$/;
const NANP_E164_RE = /^\+1([2-9]\d{2})\d{7}$/;
const OUTBOUND_MEMBER_LIMIT = 3;
const OUTBOUND_BUSINESS_LIMIT = 5;
const PROPOSE_MEMBER_LIMIT = 10;
const PROPOSE_BUSINESS_LIMIT = 20;
const OUTBOUND_WINDOW_MS = 15 * 60 * 1000;
const ESTABLISHED_CONTACT_AGE_MS = 24 * 60 * 60 * 1000;

/** Premium-rate / toll-fraud / emergency NANP area codes unconditionally refused. */
const BLOCKED_NANP_NPAS: ReadonlySet<string> = new Set([
  '900',
  '976',
  '500',
  '700',
  '710',
  '911',
  '411',
]);

/** Non-US/CA NANP country/territory area codes keyed by ISO-2 country code. */
const NANP_COUNTRY_NPAS: Readonly<Record<string, readonly string[]>> = {
  TT: ['868'],
  JM: ['876', '658'],
  BB: ['246'],
  BS: ['242'],
  AI: ['264'],
  AG: ['268'],
  VG: ['284'],
  KY: ['345'],
  BM: ['441'],
  GD: ['473'],
  TC: ['649'],
  MS: ['664'],
  SX: ['721'],
  LC: ['758'],
  DM: ['767'],
  VC: ['784'],
  DO: ['809', '829', '849'],
  KN: ['869'],
  VI: ['340'],
  PR: ['787', '939'],
  GU: ['671'],
  MP: ['670'],
  AS: ['684'],
};

const ALL_NON_US_CA_NANP_NPAS: ReadonlySet<string> = new Set(
  Object.values(NANP_COUNTRY_NPAS).flat(),
);

/** Official Canadian NANP area codes (explicitly separated from US). */
const CA_NANP_NPAS: ReadonlySet<string> = new Set([
  '204', '226', '236', '249', '250', '263', '289', '306', '343', '354',
  '365', '367', '368', '382', '387', '403', '416', '418', '428', '431',
  '437', '438', '450', '468', '474', '506', '514', '519', '548', '579',
  '581', '584', '587', '604', '613', '639', '647', '672', '683', '705',
  '709', '742', '753', '778', '780', '782', '807', '819', '825', '867',
  '873', '879', '902', '905', '942',
]);

/** Non-NANP country ISO-2 -> E.164 calling-code prefixes for outbound voice allowlisting. */
const NON_NANP_COUNTRY_PREFIX: Readonly<Record<string, readonly string[]>> = {
  GY: ['+592'],
  GB: ['+44'],
  UK: ['+44'],
  AU: ['+61'],
  NZ: ['+64'],
  IN: ['+91'],
  ZA: ['+27'],
  NG: ['+234'],
  DE: ['+49'],
  FR: ['+33'],
  ES: ['+34'],
  MX: ['+52'],
  BR: ['+55'],
};

function baseUrl(): string {
  // The voice bridge lives on the API host, not the web app host (APP_URL
  // points at the Next.js app in dev).
  return (process.env.PUBLIC_BASE_URL ?? process.env.API_URL ?? 'http://localhost:3001').replace(/\/$/, '');
}

function normalizeCountryCode(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper === 'TRINIDAD AND TOBAGO' || upper === 'TRINIDAD & TOBAGO') return 'TT';
  if (upper === 'UNITED STATES' || upper === 'USA') return 'US';
  if (upper === 'CANADA') return 'CA';
  if (upper === 'UNITED KINGDOM') return 'GB';
  if (upper === 'JAMAICA') return 'JM';
  if (upper === 'BARBADOS') return 'BB';
  return upper;
}

function isDestinationAllowedForCountries(e164: string, allowedCountries: readonly string[]): boolean {
  if (allowedCountries.length === 0) return false;
  const normalizedSet = new Set(allowedCountries.map(normalizeCountryCode));

  if (e164.startsWith('+1')) {
    const match = NANP_E164_RE.exec(e164);
    if (!match) return false;
    const npa = match[1];
    if (BLOCKED_NANP_NPAS.has(npa)) return false;

    // Specific Caribbean / non-US-CA NANP country codes require that exact country to be allowed.
    if (ALL_NON_US_CA_NANP_NPAS.has(npa)) {
      for (const [country, npas] of Object.entries(NANP_COUNTRY_NPAS)) {
        if (npas.includes(npa) && normalizedSet.has(country)) {
          return true;
        }
      }
      return false;
    }

    // Canadian NPAs require CA to be explicitly allowed.
    if (CA_NANP_NPAS.has(npa)) {
      return normalizedSet.has('CA');
    }

    // Remaining valid NANP NPAs belong to the US.
    return normalizedSet.has('US');
  }

  for (const country of normalizedSet) {
    const prefixes = NON_NANP_COUNTRY_PREFIX[country];
    if (prefixes && prefixes.some((p) => e164.startsWith(p))) {
      return true;
    }
  }
  return false;
}

type OutboundRequest = Request & { user?: { id?: string; role?: string } };

@HiddenModuleWrites('key_voice', 'crm')
@Controller('api/v1/cortex/phone')
export class PhoneVoiceController {
  private readonly logger = new Logger(PhoneVoiceController.name);
  private readonly localRateWindows = new Map<string, number[]>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(KeyActionBoundaryService) private readonly actionBoundary: KeyActionBoundaryService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
    @Optional() @Inject(ContactAuditService) private readonly contactAudit?: ContactAuditService,
  ) {}

  /** Test helper for resetting in-process outbound sliding windows between unit tests. */
  resetOutboundRateLimitsForTest(): void {
    this.localRateWindows.clear();
  }

  /**
   * Twilio inbound-call webhook. Answers with TwiML that connects the call
   * to the realtime voice bridge. Configure the number's voice webhook to:
   *   {PUBLIC_BASE_URL}/api/v1/cortex/phone/inbound?businessId=<businessId>
   *
   * V1-14 (CF-47): the stream URL used to carry `?businessId=` as well, and
   * the stream bound whatever tenant its upgrade URL named. This is the only
   * place a tenant is proven (by Twilio's signature, checked first), so the
   * tenant now leaves here inside a short-lived signed token, bound to the
   * call's CallSid, as a <Parameter> of the <Stream> noun. Twilio delivers
   * custom parameters in the stream's `start` frame (it does not forward a
   * query string on the stream URL); the stream binds the tenant from that
   * token only.
   */
  @Post('inbound')
  inbound(@Query('businessId') businessId: string, @Req() req: Request, @Res() res: Response) {
    if (!businessId) {
      throw new BadRequestException('businessId is required');
    }
    this.assertValidTwilioSignature(req);

    const body = (req.body ?? {}) as Record<string, unknown>;
    const callSid = typeof body.CallSid === 'string' && body.CallSid.length > 0 ? body.CallSid : undefined;
    // base64url segments joined by '.': nothing in it needs XML escaping.
    const tenantToken = mintPhoneStreamToken(businessId, { callSid });
    const wsUrl = `${baseUrl().replace(/^http/, 'ws')}${STREAM_PATH}`;
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${wsUrl}">
      <Parameter name="${PHONE_STREAM_TOKEN_PARAM}" value="${tenantToken}" />
    </Stream>
  </Connect>
</Response>`;
    res.type('text/xml').send(twiml);
  }

  private async validateOutboundDestination(
    dto: { to?: unknown; purpose?: string; businessId?: unknown },
    businessId: string | undefined,
    req?: OutboundRequest,
  ): Promise<{
    trimmedTo: string;
    businessId: string;
    principalUserId: string;
    purpose: string | null;
    requiresOwnerApproval: boolean;
  }> {
    if (keyDisabled()) {
      throw keyDisabledRefusal();
    }

    const to = dto?.to;
    if (typeof to !== 'string' || !to) throw new BadRequestException('to is required');
    if (dto?.businessId !== undefined && typeof dto.businessId !== 'string') {
      throw new BadRequestException('businessId must be a string');
    }
    if (!businessId) throw new BadRequestException('businessId is required');
    const trimmedTo = to.trim();
    if (!E164_RE.test(trimmedTo)) {
      throw new BadRequestException('Destination phone number must be valid E.164 format (e.g. +18685551234)');
    }

    const principalUserId =
      typeof req?.user?.id === 'string' && req.user.id.trim().length > 0 ? req.user.id.trim() : null;
    if (!principalUserId) {
      throw new ForbiddenException('An authenticated member principal is required for outbound voice calls');
    }

    const autonomyProfile = await this.prisma.client.businessAutonomyProfile.findUnique({
      where: { businessId },
      select: { globalKillSwitch: true },
    });
    if (autonomyProfile?.globalKillSwitch) {
      throw new ForbiddenException('Outbound voice calls are halted while the business KEY kill switch is active');
    }

    // Require an explicit per-business phoneVoice.allowedCountries allowlist; refuse fail-closed when unset.
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, country: true, metaData: true },
    });
    const meta =
      business?.metaData && typeof business.metaData === 'object' && !Array.isArray(business.metaData)
        ? (business.metaData as Record<string, unknown>)
        : {};
    const phoneVoiceMeta =
      meta.phoneVoice && typeof meta.phoneVoice === 'object' && !Array.isArray(meta.phoneVoice)
        ? (meta.phoneVoice as Record<string, unknown>)
        : null;
    const allowedCountries = Array.isArray(phoneVoiceMeta?.allowedCountries)
      ? phoneVoiceMeta.allowedCountries.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      : [];

    if (allowedCountries.length === 0) {
      throw new ForbiddenException('Outbound voice calls require an explicit country allowlist configured on this business');
    }
    if (!isDestinationAllowedForCountries(trimmedTo, allowedCountries)) {
      throw new ForbiddenException('Destination country/area code is not allowed for outbound voice calls on this business');
    }

    const matchingContacts = await this.prisma.client.contact.findMany({
      where: {
        businessId,
        deletedAt: null,
        archivedAt: null,
        OR: [
          { phoneNormalized: trimmedTo },
          { phone: trimmedTo },
          { secondaryPhone: trimmedTo },
          { whatsappNumber: trimmedTo },
        ],
      },
      select: {
        id: true,
        doNotContact: true,
        createdAt: true,
        phoneUpdatedAt: true,
        phoneVoiceApprovedAt: true,
        phoneVoiceApprovedBy: true,
        phoneVoiceApprovedPhone: true,
      },
    });
    if (matchingContacts.length === 0) {
      throw new ForbiddenException('Outbound voice calls are restricted to active contacts of this business');
    }
    if (matchingContacts.some((c) => c.doNotContact)) {
      throw new ForbiddenException('Cannot place an outbound voice call to a contact marked do-not-contact');
    }

    // IA-012 S4-R / R5A-S1 / D-384 R3: key the 24h established-contact window strictly
    // on `phoneUpdatedAt` (fail closed if unstamped) and honor ONLY server-controlled
    // owner-approval columns written by POST outbound/approve-contact whose
    // `phoneVoiceApprovedPhone` matches the dialed E.164 destination exactly.
    const nowMs = Date.now();
    const hasEstablishedContact = matchingContacts.some((c) => {
      const agedIn =
        c.phoneUpdatedAt instanceof Date &&
        Number.isFinite(c.phoneUpdatedAt.getTime()) &&
        nowMs - c.phoneUpdatedAt.getTime() >= ESTABLISHED_CONTACT_AGE_MS;
      const ownerVerified =
        c.phoneVoiceApprovedAt instanceof Date &&
        Number.isFinite(c.phoneVoiceApprovedAt.getTime()) &&
        typeof c.phoneVoiceApprovedBy === 'string' &&
        c.phoneVoiceApprovedBy.trim().length > 0 &&
        c.phoneVoiceApprovedPhone === trimmedTo;
      return agedIn || ownerVerified;
    });

    return {
      trimmedTo,
      businessId,
      principalUserId,
      purpose: typeof dto?.purpose === 'string' ? dto.purpose.trim() : null,
      requiresOwnerApproval: !hasEstablishedContact,
    };
  }

  /**
   * IA-012 S4-R / D-384 R1: owner-only endpoint to mark a contact's current phone
   * number as verified for outbound voice calls (bypassing the 24h newly-set-phone wait).
   * Requires Membership.role === 'OWNER' and crm:write scope; writes server-only columns.
   */
  @Post('outbound/approve-contact')
  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('crm', 'write')
  async approveOutboundContact(
    @Body() dto: { contactId?: unknown; phone?: unknown; businessId?: unknown },
    @GuardedBusinessId() businessId: string | undefined,
    @Req() req?: OutboundRequest,
  ) {
    if (!businessId) throw new BadRequestException('businessId is required');
    const contactId =
      typeof dto?.contactId === 'string' && dto.contactId.trim().length > 0 ? dto.contactId.trim() : null;
    if (!contactId) throw new BadRequestException('contactId is required');

    const principalUserId =
      typeof req?.user?.id === 'string' && req.user.id.trim().length > 0 ? req.user.id.trim() : null;
    if (!principalUserId) {
      throw new ForbiddenException('An authenticated business owner is required');
    }

    const isOwner = await this.actionBoundary.isActiveBusinessOwner(businessId, principalUserId);
    if (!isOwner) {
      throw new ForbiddenException('Only the business owner may approve a contact for outbound voice calls');
    }

    const requestedPhone =
      typeof dto?.phone === 'string' && dto.phone.trim().length > 0 ? dto.phone.trim() : null;
    if (!requestedPhone) {
      throw new BadRequestException('phone is required to approve a contact for outbound voice calls');
    }

    const contact = await this.prisma.client.contact.findFirst({
      where: { id: contactId, businessId, deletedAt: null, archivedAt: null },
      select: {
        id: true,
        phone: true,
        phoneNormalized: true,
        secondaryPhone: true,
        whatsappNumber: true,
        phoneUpdatedAt: true,
        doNotContact: true,
        phoneVoiceApprovedAt: true,
        phoneVoiceApprovedBy: true,
        phoneVoiceApprovedPhone: true,
      },
    });
    if (!contact) {
      throw new ForbiddenException('Active contact not found in this business');
    }
    if (contact.doNotContact) {
      throw new ForbiddenException('Cannot approve a contact marked do-not-contact');
    }

    const candidatePhones = [
      contact.phoneNormalized,
      contact.phone,
      contact.secondaryPhone,
      contact.whatsappNumber,
    ].filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
    const approvedPhone = candidatePhones.find((p) => p.trim() === requestedPhone) ?? null;
    if (!approvedPhone) {
      throw new BadRequestException('Contact does not have a matching phone number to approve');
    }

    const approvedAt = new Date();
    const auditWriter = this.contactAudit ?? new ContactAuditService(this.prisma);
    await this.prisma.client.$transaction(async (tx) => {
      // IA-012 R8 (R7A-S4 / R7A-C4): compare-and-set against the read phone state and
      // phoneUpdatedAt inside the transaction so a concurrent phone change cannot be
      // overwritten with a stale approval; a lost race returns HTTP 409 with no audit row.
      const updated = await tx.contact.updateMany({
        where: {
          id: contact.id,
          businessId,
          deletedAt: null,
          archivedAt: null,
          phoneUpdatedAt: contact.phoneUpdatedAt ?? null,
          phone: contact.phone,
          phoneNormalized: contact.phoneNormalized,
          secondaryPhone: contact.secondaryPhone,
          whatsappNumber: contact.whatsappNumber,
        },
        data: {
          phoneVoiceApprovedAt: approvedAt,
          phoneVoiceApprovedBy: principalUserId,
          phoneVoiceApprovedPhone: approvedPhone,
        },
      });
      if (updated.count === 0) {
        throw new ConflictException(
          'Contact phone number changed while approving; please review the updated contact and retry',
        );
      }

      await auditWriter.writeOrThrow(
        {
          businessId,
          contactId: contact.id,
          action: 'updated',
          entityType: 'contact',
          entityId: contact.id,
          actor: { id: principalUserId, type: 'USER' },
          before: {
            phoneVoiceApprovedAt: contact.phoneVoiceApprovedAt?.toISOString() ?? null,
            phoneVoiceApprovedBy: contact.phoneVoiceApprovedBy ?? null,
            phoneVoiceApprovedPhone: contact.phoneVoiceApprovedPhone ?? null,
          },
          after: {
            phoneVoiceApprovedAt: approvedAt.toISOString(),
            phoneVoiceApprovedBy: principalUserId,
            phoneVoiceApprovedPhone: approvedPhone,
          },
          reason: 'owner_outbound_voice_phone_approved',
          ip: null,
          userAgent: null,
          skipFields: ['updatedAt', 'createdAt', 'lastInteractionAt'],
        },
        tx,
      );
    });

    return {
      contactId: contact.id,
      businessId,
      approvedPhone,
      approvedBy: principalUserId,
      approvedAt: approvedAt.toISOString(),
    };
  }

  /**
   * Propose a governed outbound voice call. Creates a fingerprinted PENDING
   * KeyActionProposal (`phone_voice_outbound_call`, tier 3) that an owner or
   * tier-3+ approver approves via POST /key-autonomy/businesses/:businessId/actions/proposals/:proposalId/approve
   * before POST /api/v1/cortex/phone/outbound executes it.
   */
  @Post('outbound/propose')
  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('crm', 'write')
  async proposeOutbound(
    @Body() dto: { to?: unknown; purpose?: string; businessId?: unknown },
    @GuardedBusinessId() businessId: string | undefined,
    @Req() req?: OutboundRequest,
  ) {
    const validated = await this.validateOutboundDestination(dto, businessId, req);
    await this.enforceOutboundRateLimit(
      `phone_propose:member:${validated.businessId}:${validated.principalUserId}`,
      PROPOSE_MEMBER_LIMIT,
    );
    await this.enforceOutboundRateLimit(
      `phone_propose:business:${validated.businessId}`,
      PROPOSE_BUSINESS_LIMIT,
    );
    try {
      const prepared = await this.actionBoundary.prepareGovernedEffect(
        validated.businessId,
        'phone_voice_outbound_call',
        { to: validated.trimmedTo, purpose: validated.purpose },
        {
          surface: 'PROPOSAL',
          principalUserId: validated.principalUserId,
          title: `Outbound voice call to ${validated.trimmedTo}`,
          summary: validated.purpose ?? 'Outbound voice call',
        },
      );
      return {
        ...prepared,
        requiresOwnerApproval: validated.requiresOwnerApproval,
        approvalEndpoint: `/key-autonomy/businesses/${encodeURIComponent(validated.businessId)}/actions/proposals/${encodeURIComponent(prepared.actionId)}/approve`,
      };
    } catch (err: unknown) {
      if (err instanceof ActionNotClearedError) {
        throw new ForbiddenException({
          code: err.code,
          message: safeBoundaryRefusalMessage(err.code),
        });
      }
      throw err;
    }
  }

  /**
   * Place an outbound call whose audio is handled by the voice bridge.
   * Requires TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_PHONE_NUMBER and
   * an owner/tier-3+ APPROVED KeyActionProposal (`actionId`) matching `(to, purpose)`.
   *
   * IA-012: enforces KEY_DISABLED, per-business kill switch, ModuleScopeGuard
   * (crm:write), strict E.164 destination restricted to the business's own
   * active non-doNotContact contacts & explicit country/NANP allowlist, owner
   * approval on newly created contacts, and KeyActionBoundaryService clearance.
   * Provider config and atomic rate limits run in `beforeClaim` so 503/429
   * refusals never burn the single-use approval.
   */
  @Post('outbound')
  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('crm', 'write')
  async outbound(
    @Body() dto: { to?: unknown; purpose?: string; businessId?: unknown; actionId?: unknown },
    @GuardedBusinessId() businessId: string | undefined,
    @Req() req?: OutboundRequest,
  ) {
    const validated = await this.validateOutboundDestination(dto, businessId, req);
    const actionId = typeof dto?.actionId === 'string' && dto.actionId.trim().length > 0 ? dto.actionId.trim() : null;

    try {
      const outcome = await this.actionBoundary.admitGovernedEffect(
        validated.businessId,
        'phone_voice_outbound_call',
        {
          to: validated.trimmedTo,
          purpose: validated.purpose,
        },
        {
          surface: 'PROPOSAL',
          principalUserId: validated.principalUserId,
          actionId,
          requireOwnerApprover: validated.requiresOwnerApproval,
          beforeClaim: async () => {
            const sid = process.env.TWILIO_ACCOUNT_SID;
            const token = process.env.TWILIO_AUTH_TOKEN;
            const from = process.env.TWILIO_PHONE_NUMBER;
            if (!sid || !token || !from) {
              throw new ServiceUnavailableException('Twilio is not configured (TWILIO_ACCOUNT_SID/AUTH_TOKEN/PHONE_NUMBER)');
            }
            await this.enforceOutboundRateLimit(
              `phone_outbound:member:${validated.businessId}:${validated.principalUserId}`,
              OUTBOUND_MEMBER_LIMIT,
            );
            await this.enforceOutboundRateLimit(
              `phone_outbound:business:${validated.businessId}`,
              OUTBOUND_BUSINESS_LIMIT,
            );
          },
        },
        async () => {
          const sid = process.env.TWILIO_ACCOUNT_SID!;
          const token = process.env.TWILIO_AUTH_TOKEN!;
          const from = process.env.TWILIO_PHONE_NUMBER!;
          const url = `${baseUrl()}${INBOUND_PATH}?businessId=${encodeURIComponent(validated.businessId)}`;
          const client = twilio(sid, token);
          const call = await client.calls.create({ to: validated.trimmedTo, from, url });
          return { callSid: call.sid, status: call.status, to: validated.trimmedTo };
        },
      );
      return outcome.result;
    } catch (err: unknown) {
      if (err instanceof ActionNotClearedError) {
        throw new ForbiddenException({
          code: err.code,
          message: safeBoundaryRefusalMessage(err.code),
        });
      }
      throw err;
    }
  }

  private static readonly OUTBOUND_RATE_LIMIT_LUA = `
    redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, tonumber(ARGV[1]))
    local count = redis.call('ZCARD', KEYS[1])
    if count >= tonumber(ARGV[4]) then
      return 0
    end
    redis.call('ZADD', KEYS[1], tonumber(ARGV[2]), ARGV[5])
    redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[3]))
    return 1
  `;

  private async enforceOutboundRateLimit(key: string, limit: number): Promise<void> {
    const now = Date.now();
    const windowStart = now - OUTBOUND_WINDOW_MS;

    if (this.redis) {
      try {
        const member = `${now}:${Math.random().toString(36).slice(2, 10)}`;
        const allowed = await this.redis.eval(
          PhoneVoiceController.OUTBOUND_RATE_LIMIT_LUA,
          1,
          key,
          String(windowStart),
          String(now),
          String(OUTBOUND_WINDOW_MS),
          String(limit),
          member,
        );
        if (allowed === 0) {
          throw new HttpException('Outbound voice call rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        }
        if (allowed !== 1) {
          throw new ServiceUnavailableException('Rate limiter returned unexpected response; outbound voice calls fail closed');
        }
        return;
      } catch (err: unknown) {
        if (err instanceof HttpException) throw err;
        throw new ServiceUnavailableException('Rate limiter unavailable; outbound voice calls fail closed');
      }
    }

    const stamps = (this.localRateWindows.get(key) ?? []).filter((ts) => ts > windowStart);
    if (stamps.length >= limit) {
      this.localRateWindows.set(key, stamps);
      throw new HttpException('Outbound voice call rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
    }
    stamps.push(now);
    this.localRateWindows.set(key, stamps);
  }

  /**
   * Verify the call really came from Twilio — and REFUSE when we cannot tell.
   *
   * This used to read:
   *
   *     const token = process.env.TWILIO_AUTH_TOKEN;
   *     if (!token) return; // dev convenience; production must configure the token
   *
   * Nothing enforced that comment. Measured 2026-08-10: `.env.production`
   * contains no TWILIO_* variables at all, so on the live server the check
   * returned immediately and `POST /cortex/phone/inbound?businessId=<anything>`
   * was completely unauthenticated — accepting an attacker-supplied tenant id
   * and answering with TwiML carrying the voice-bridge WebSocket URL for that
   * business.
   *
   * An unconfigured verifier that accepts everything is worse than no endpoint,
   * because the route looks protected in review: there IS a signature check,
   * and it is called on the first line. This is the same failure the CI gate in
   * scripts/deploy.sh was fixed for — "an unavailable checker that waves the
   * deploy through is the same failure one layer down" — so it takes the same
   * shape: fail closed, and make the escape hatch explicit enough that nobody
   * sets it by accident.
   *
   * PHONE_VOICE_ALLOW_UNVERIFIED=1 restores the old behaviour for local work
   * against a tunnel, where Twilio's signature is computed over a URL the
   * server cannot reconstruct. It logs every time it is used, because a
   * bypass nobody can see is how this started.
   */
  private assertValidTwilioSignature(req: Request) {
    const token = process.env.TWILIO_AUTH_TOKEN;

    if (!token) {
      if (process.env.PHONE_VOICE_ALLOW_UNVERIFIED === '1') {
        this.logger.warn(
          'PHONE_VOICE_ALLOW_UNVERIFIED=1 — accepting an UNVERIFIED inbound call webhook. ' +
            'Never set this in production.',
        );
        return;
      }
      throw new ForbiddenException(
        'Inbound voice webhook rejected: TWILIO_AUTH_TOKEN is not configured, so this ' +
          'request cannot be verified as coming from Twilio.',
      );
    }

    const signature = req.headers['x-twilio-signature'] as string | undefined;
    const url = `${baseUrl()}${req.originalUrl}`;
    const valid = twilio.validateRequest(token, signature ?? '', url, req.body as Record<string, unknown>);
    if (!valid) {
      throw new BadRequestException('Invalid Twilio signature');
    }
  }
}
