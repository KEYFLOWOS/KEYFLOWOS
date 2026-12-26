import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, Inject, OnModuleInit, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../core/prisma/prisma.service';
import { DurableOutboxService } from '../../core/deterministic/durable-outbox.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import { isBusinessOwnerMember } from '../../core/auth/business-owner';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { EntityResolutionService } from '../../core/connectors/entity-resolution.service';
import { encryptToken, decryptToken, isTokenEncrypted } from '../../core/crypto/token-crypto';
import { KeyInboxService } from '../key-inbox/key-inbox.service';
import { KEY_INBOX_CHANNELS } from '../../core/communications/key-inbox.constants';
import type { ResolvedEntity } from '../../core/connectors/entity-resolution.service';
import { STAFF_CHAT_BRIDGE_PORT, StaffChatBridgePort } from '../../core/ports/commerce-structure-ports';
import { schedulersDisabled } from '../../core/config/env';
import { WhatsAppMessagingDelegate, type WhatsAppMessagingHost } from './delegates/whatsapp-messaging.delegate';
import {
  evaluateVoiceNoteTranscriptionPolicy,
  evaluateWhatsAppOutboundLock,
  type ParsedMetaCoexistenceEvent,
  type WhatsAppCoexistenceStatus,
  type WhatsAppMediaAttachmentRef,
  type WhatsAppNormalizedMessageType,
} from '@keyflow/shared';

export interface WhatsAppGroundedDraftResult {
  readonly conversationId: string;
  readonly allowed: boolean;
  readonly blockedCode?: string;
  readonly blockedReason?: string;
  readonly withinWindow: boolean;
  readonly suggestedMode: 'free_text' | 'template_required';
  readonly draftText: string;
  readonly groundedSignals: {
    readonly contactName: string;
    readonly businessName: string;
    readonly detectedIntent: 'payment' | 'booking' | 'pricing' | 'general';
    readonly openInvoicesCount: number;
    readonly openInvoicesTotal: number;
    readonly currency: string;
    readonly nextBookingAt: string | null;
    readonly nextBookingService: string | null;
  };
}

export interface WhatsAppMessage {
  to: string;
  body: string;
  templateName?: string;
  templateData?: Record<string, string>;
}

export interface WhatsAppInboundPayload {
  from: string;
  body?: string;
  externalId?: string;
  senderName?: string;
  provider?: 'twilio' | 'meta';
  messageType?: WhatsAppNormalizedMessageType;
  media?: WhatsAppMediaAttachmentRef | null;
  rawPayload?: Record<string, unknown>;
  receivedAt?: Date;
}

export interface WhatsAppConfig {
  provider: 'twilio' | 'meta' | 'mock';
  accountSid?: string;
  authToken?: string;
  phoneNumberId?: string;
  accessToken?: string;
  fromNumber?: string;
  outboundLocked?: boolean;
  voiceNoteMonthlyBudgetMicroUsd?: number;
}

export interface WhatsAppTemplateSummary {
  name: string;
  language: string;
  category?: string;
  variableCount: number;
}

/** Shape of a template as returned by the Meta Graph API. */
interface MetaTemplate {
  name: string;
  language: string;
  category?: string;
  status?: string;
  components?: Array<{ type?: string; text?: string }>;
}

/**
 * How many `{{n}}` placeholders the template body takes.
 *
 * The drawer renders exactly this many inputs, so an undercount silently sends
 * a template with missing variables — which Meta rejects at delivery time.
 * Counting DISTINCT indices matters: `{{1}} … {{1}}` is one variable, not two.
 */
function countTemplateVariables(t: MetaTemplate): number {
  const body = (t.components ?? []).find((c) => (c.type ?? '').toUpperCase() === 'BODY');
  if (!body?.text) return 0;
  const found = new Set<string>();
  for (const m of body.text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) found.add(m[1]);
  return found.size;
}

/**
 * The drawer sends template variables as a positional array; Meta and Twilio
 * both take them keyed by their 1-based index.
 */
export function toTemplateData(params?: unknown): Record<string, string> | undefined {
  // Defensive against a non-array value. templateParams is stored as raw Json
  // and reaches here from a scheduled row, so a malformed one must not throw
  // inside the dispatch cron and strand the whole batch.
  if (!Array.isArray(params) || params.length === 0) return undefined;
  const out: Record<string, string> = {};
  params.forEach((v, i) => {
    out[String(i + 1)] = String(v);
  });
  return out;
}

/** Fields that should be encrypted at rest */
const SENSITIVE_FIELDS = ['authToken', 'accessToken', 'accountSid'] as const;

type SensitiveField = (typeof SENSITIVE_FIELDS)[number];

/**
 * R0-SEC2 (owner ruling D-11): the refusal a non-owner gets on PATCH
 * .../config, the code every D-11 business-config writer answers
 * (IdentityService, TemplatesService, OnboardingConciergeService,
 * BusinessGenesisService, FinanceSettingsService).
 */
export const BUSINESS_PROFILE_OWNER_ONLY = 'BUSINESS_PROFILE_OWNER_ONLY';

/** R0-SEC2 review SEC2-R1: PATCH .../config refuses a credential that is already ciphertext (400). */
export const WHATSAPP_CREDENTIAL_CIPHERTEXT = 'WHATSAPP_CREDENTIAL_CIPHERTEXT';

/** R0-SEC2 review SEC2-R3: PATCH .../config refuses a phoneNumberId another business holds (409). */
export const WHATSAPP_PHONE_NUMBER_ID_IN_USE = 'WHATSAPP_PHONE_NUMBER_ID_IN_USE';

/** Advisory-lock namespace serialising claims of one phoneNumberId (saveConfig). */
const PHONE_NUMBER_ID_LOCK_NAMESPACE = 'whatsapp:phone-number-id:';

/**
 * What GET .../config answers (R0-SEC2-WHATSAPP-CONFIG-AUTHORITY). Never a
 * secret value: each credential is whether it is stored, and its last 4
 * characters only for a member who may write the config. phoneNumberId (what
 * the shared webhook routes inbound by) is also answered only to that member.
 * No credential is answered under its own field name, so a form that sends
 * this view back to PATCH writes no mask over a stored token.
 */
export interface WhatsAppConfigView {
  provider: WhatsAppConfig['provider'];
  fromNumber: string | null;
  phoneNumberId?: string | null;
  credentials: Record<SensitiveField, { configured: boolean; last4: string | null }>;
}

/**
 * A submitted credential that does not replace the stored one: absent, not a
 * string, blank, or the "•••• 1234" preview shape the connector framework uses.
 */
function isKeptCredential(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const v = value.trim();
  return v.length === 0 || v.startsWith('•');
}

function encryptConfig(config: WhatsAppConfig): WhatsAppConfig {
  const encrypted = { ...config };
  for (const field of SENSITIVE_FIELDS) {
    const value = encrypted[field];
    if (value && typeof value === 'string') {
      (encrypted as unknown as Record<string, string | undefined>)[field] = encryptToken(value) ?? undefined;
    }
  }
  return encrypted;
}

function decryptConfig(config: WhatsAppConfig): WhatsAppConfig {
  const decrypted = { ...config };
  for (const field of SENSITIVE_FIELDS) {
    const value = decrypted[field];
    if (value && typeof value === 'string') {
      (decrypted as unknown as Record<string, string | undefined>)[field] = decryptToken(value) ?? undefined;
    }
  }
  return decrypted;
}

@Injectable()
export class WhatsAppService implements OnModuleInit {
  private readonly logger = new Logger(WhatsAppService.name);

  private static readonly OUTBOX_AGGREGATE_TYPE = 'whatsapp_outbound';

  private static readonly PERMANENT_WHATSAPP_ERRORS = new Set([
    'WhatsApp not configured',
    'Invalid phone number',
    'Unknown provider',
  ]);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(EntityResolutionService) private readonly entityResolution: EntityResolutionService,
    @Inject(KeyInboxService) private readonly keyInbox: KeyInboxService,
    @Optional() @Inject(STAFF_CHAT_BRIDGE_PORT) private readonly staffChat?: StaffChatBridgePort,
    @Optional() @Inject(DurableOutboxService) private readonly outbox?: DurableOutboxService,
  ) {}

  private _messagingDelegate?: WhatsAppMessagingDelegate;
  private get messagingDelegate(): WhatsAppMessagingDelegate {
    return (this._messagingDelegate ??= new WhatsAppMessagingDelegate(this as unknown as WhatsAppMessagingHost));
  }

  onModuleInit(): void {
    this.outbox?.registerHandler(WhatsAppService.OUTBOX_AGGREGATE_TYPE, async (envelope) => {
      const payload = envelope.payload as { message?: WhatsAppMessage } | null;
      if (!payload?.message?.to || !payload?.message?.body) return;
      const res = await this.sendMessage(envelope.businessId, payload.message);
      if (!res.success && !WhatsAppService.PERMANENT_WHATSAPP_ERRORS.has(res.error ?? '')) {
        throw new Error(res.error ?? 'Transient WhatsApp delivery failure');
      }
    });
  }

  async receiveInbound(businessId: string, payload: WhatsAppInboundPayload) {
    const resolved = await this.messagingDelegate.receiveInbound(businessId, payload);

    // UH-06: Cost-tracked voice-note transcription policy gate (fail-closed on LLM_DISABLED or budget cap)
    if (payload.messageType === 'audio' && payload.media && resolved.matchedOn !== 'staff_position') {
      const cfg = await this.getConfig(businessId);
      const transcriptionDecision = evaluateVoiceNoteTranscriptionPolicy({
        mimeType: payload.media.mimeType,
        durationSec: payload.media.durationSec,
        sizeBytes: payload.media.sizeBytes,
        llmDisabled: process.env.LLM_DISABLED === '1',
        monthlyBudgetMicroUsd: cfg?.voiceNoteMonthlyBudgetMicroUsd,
      });
      this.events.emit('whatsapp.voice_note.received', {
        businessId,
        contactId: resolved.contactId,
        externalId: payload.externalId ?? null,
        from: payload.from,
        media: payload.media,
        transcriptionDecision,
        receivedAt: payload.receivedAt ?? new Date(),
      });
    }

    return resolved;
  }

  /**
   * UH-06 — WhatsApp Business App Coexistence (`smb_message_echoes`).
   *
   * Captures replies sent by the owner/team directly from the physical WhatsApp
   * Business phone app so CRM history and KEY Inbox never go blind during coexistence.
   * Deduplicates by `wamid` so messages originated by KEYFLOW OS itself never
   * double-record, and NEVER triggers staff-chat commands or auto-replies.
   */
  async receiveCoexistenceEcho(
    businessId: string,
    echo: ParsedMetaCoexistenceEvent,
  ): Promise<{ captured: boolean; deduplicated: boolean; contactId: string | null }> {
    return runForTenant(businessId, async () => {
      const existingWa = await this.prisma.client.whatsAppMessage.findFirst({
        where: { businessId, wamid: echo.externalId },
        select: { id: true },
      });
      if (existingWa) {
        return { captured: false, deduplicated: true, contactId: null };
      }

      const existingInbox = await this.prisma.client.keyInboxMessage.findFirst({
        where: {
          businessId,
          channel: KEY_INBOX_CHANNELS.WHATSAPP,
          externalMessageId: echo.externalId,
        },
        select: { id: true },
      });
      if (existingInbox) {
        return { captured: false, deduplicated: true, contactId: null };
      }

      const resolved = await this.entityResolution.resolveContact(businessId, {
        source: 'whatsapp',
        phone: echo.customerPhone,
      });

      const normalizedCustomer = this.normalizePhone(echo.customerPhone) ?? echo.customerPhone;
      const body = echo.body || '';
      const at = echo.receivedAt ?? new Date();

      await this.recordMessage(businessId, normalizedCustomer, {
        direction: 'OUTBOUND',
        body: body || null,
        status: 'SENT',
        contactId: resolved.contactId,
        wamid: echo.externalId,
        at,
      });

      try {
        const thread = await this.keyInbox.upsertThread({
          businessId,
          channel: KEY_INBOX_CHANNELS.WHATSAPP,
          externalThreadId: normalizedCustomer,
          contactId: resolved.contactId || null,
          subject: this.truncate(body || 'WhatsApp phone reply', 100),
          status: 'OPEN',
          priority: 'NORMAL',
          metadata: {
            provider: 'meta',
            coexistencePhoneEcho: true,
          },
        });

        await this.keyInbox.addMessage({
          businessId,
          threadId: thread.id,
          channel: KEY_INBOX_CHANNELS.WHATSAPP,
          direction: 'OUTBOUND',
          senderName: 'Owner (WhatsApp Business Phone)',
          senderPhone: echo.displayPhoneNumber ?? null,
          senderHandle: echo.displayPhoneNumber ?? echo.phoneNumberId,
          contentText: body,
          externalMessageId: echo.externalId,
          receivedAt: at,
          skipAnalysis: true,
          metadata: {
            provider: 'meta',
            source: 'whatsapp_coexistence_phone_echo',
            messageType: echo.messageType,
            media: echo.media,
          },
        });
      } catch (err: unknown) {
        this.logger.warn(
          `Failed to mirror WhatsApp coexistence echo ${echo.externalId} into KEYInbox: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      this.events.emit('whatsapp.coexistence.echo_captured', {
        businessId,
        contactId: resolved.contactId,
        customerPhone: normalizedCustomer,
        externalId: echo.externalId,
        messageType: echo.messageType,
        body,
        media: echo.media,
        receivedAt: at,
      });

      return { captured: true, deduplicated: false, contactId: resolved.contactId };
    });
  }

  private async ingestToKeyInbox(
    businessId: string,
    payload: WhatsAppInboundPayload,
    resolved: ResolvedEntity,
  ): Promise<void> {
    return this.messagingDelegate.ingestToKeyInbox(businessId, payload, resolved);
  }

  private truncate(text: string, maxLength: number): string {
    if (!text) return 'New message';
    return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
  }

  async getConfig(businessId: string): Promise<WhatsAppConfig | null> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });
    if (!business?.metaData) return null;
    const meta = business.metaData as Record<string, unknown>;
    const wa = meta.whatsapp as WhatsAppConfig | undefined;
    if (!wa) return null;
    return decryptConfig(wa);
  }

  /**
   * Who may write the WhatsApp config, and read the writer-only fields of its
   * view: the business owner only — R0-SEC2-WHATSAPP-CONFIG-AUTHORITY, owner
   * ruling D-11 (the business profile, its sending identity and sibling
   * business-config writes are OWNER only, regardless of granted scopes). The
   * config is the identity the business sends from (its Meta phone number id
   * and access token, or its Twilio account), so replacing it is a D-11 write.
   *
   * The owner is a member holding an OWNER membership of this business, the
   * one owner rule core/auth/business-owner.ts isBusinessOwnerMember states
   * (owner rulings D-104, D-116, D-125: Business.ownerId grants nothing on its
   * own, and a recorded owner holding ADMIN or STAFF is that role, which
   * WhatsAppOperationsScopeGuard leaves to ModuleScopeGuard;
   * W11-OWNER-HELPER-D11). A SUPER_ADMIN keeps the platform bypass
   * BusinessGuard already grants. The actor is the authenticated user
   * AuthMiddleware attached (req.user); none is not the owner (fails closed).
   * Only the route's businessId is consulted.
   */
  async isConfigOwner(businessId: string, actor: { id?: string; role?: string } | undefined): Promise<boolean> {
    if (!actor?.id) return false;
    if (actor.role === 'SUPER_ADMIN') return true;
    return isBusinessOwnerMember(this.prisma.client, businessId, actor.id);
  }

  /** PATCH .../config runs this before anything is read or written: 403 BUSINESS_PROFILE_OWNER_ONLY. */
  async assertConfigOwner(businessId: string, actor: { id?: string; role?: string } | undefined): Promise<void> {
    if (await this.isConfigOwner(businessId, actor)) return;
    throw new ForbiddenException({
      code: BUSINESS_PROFILE_OWNER_ONLY,
      message: 'Only the business owner can change the WhatsApp sending configuration.',
    });
  }

  /**
   * The config as GET .../config answers it (see WhatsAppConfigView): no
   * credential value, ever. `writer` (isConfigOwner) adds phoneNumberId and
   * each credential's last 4 characters — for a value of at least 12
   * characters, so a short value is never mostly shown.
   */
  async getConfigView(businessId: string, opts: { writer: boolean }): Promise<WhatsAppConfigView | null> {
    const config = await this.getConfig(businessId);
    if (!config) return null;
    const credentials = {} as WhatsAppConfigView['credentials'];
    for (const field of SENSITIVE_FIELDS) {
      const value = config[field];
      const configured = typeof value === 'string' && value.length > 0;
      credentials[field] = {
        configured,
        last4: configured && opts.writer && value.length >= 12 ? value.slice(-4) : null,
      };
    }
    return {
      provider: config.provider,
      fromNumber: config.fromNumber ?? null,
      ...(opts.writer ? { phoneNumberId: config.phoneNumberId ?? null } : {}),
      credentials,
    };
  }

  /**
   * Store the config. The caller has passed assertConfigOwner.
   *
   * Only the config's own fields are kept (provider, phoneNumberId,
   * fromNumber and the three credentials), so a GET view sent back stores
   * none of its view fields. A credential that is absent, blank or the
   * "•••• 1234" preview shape keeps the stored one (its ciphertext, unchanged:
   * encryptToken leaves an already-encrypted value as it is), so a form that
   * resubmits the masked view never wipes or overwrites a token.
   *
   * R0-SEC2 review repairs, both refused with nothing written:
   *  - SEC2-R1: a submitted credential that is already ciphertext ("enc:v1:")
   *    answers 400 WHATSAPP_CREDENTIAL_CIPHERTEXT. encryptToken would store it
   *    as given, and one platform key decrypts every business's ciphertext, so
   *    an owner could paste another business's stored token and send with it.
   *    Only a plaintext credential or a kept one (this business's own stored
   *    ciphertext) is ever written.
   *  - SEC2-R3: a phoneNumberId another business already holds answers 409
   *    WHATSAPP_PHONE_NUMBER_ID_IN_USE. The shared webhook routes inbound by
   *    that id (business.findFirst on metaData.whatsapp.phoneNumberId, the
   *    predicate checked here), so a second holder could receive the first
   *    one's customer messages. Re-saving the id this business already stores
   *    is never refused (a pre-existing duplicate does not lock its owner out).
   *    The check and the write run in one transaction behind an advisory lock
   *    on the id, so two concurrent claims of the same id cannot both pass.
   */
  async saveConfig(businessId: string, config: WhatsAppConfig): Promise<void> {
    const submitted = (config ?? {}) as unknown as Record<string, unknown>;
    for (const field of SENSITIVE_FIELDS) {
      const value = submitted[field];
      if (!isKeptCredential(value) && isTokenEncrypted((value as string).trim())) {
        throw new BadRequestException({
          code: WHATSAPP_CREDENTIAL_CIPHERTEXT,
          message: `${field} must be the credential itself; an encrypted value is not accepted.`,
        });
      }
    }
    const plain = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : undefined);
    const next = { provider: submitted.provider } as WhatsAppConfig;
    const phoneNumberId = plain(submitted.phoneNumberId);
    if (phoneNumberId !== undefined) next.phoneNumberId = phoneNumberId;
    const fromNumber = plain(submitted.fromNumber);
    if (fromNumber !== undefined) next.fromNumber = fromNumber;

    await this.prisma.client.$transaction(async (tx) => {
      if (phoneNumberId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${PHONE_NUMBER_ID_LOCK_NAMESPACE + phoneNumberId}))`;
      }
      // FOLLOW3-D12: the business row is locked (after the phone-number-id
      // lock) before metaData is read, so a metaData write that commits
      // meanwhile (the owner's PATCH clearing a payment secret) is neither
      // undone by this write nor undoes it.
      const business = await lockBusinessMeta(tx, businessId);
      const meta = (business?.metaData as Record<string, unknown> | null) ?? {};
      const stored = (meta.whatsapp as Partial<WhatsAppConfig> | undefined) ?? {};
      if (phoneNumberId && phoneNumberId !== plain(stored.phoneNumberId)) {
        const holder = await tx.business.findFirst({
          where: { id: { not: businessId }, metaData: { path: ['whatsapp', 'phoneNumberId'], equals: phoneNumberId } },
          select: { id: true },
        });
        if (holder) {
          throw new ConflictException({
            code: WHATSAPP_PHONE_NUMBER_ID_IN_USE,
            message: 'This WhatsApp phone number id is already connected to another business.',
          });
        }
      }
      for (const field of SENSITIVE_FIELDS) {
        const value = isKeptCredential(submitted[field]) ? stored[field] : submitted[field];
        if (typeof value === 'string' && value.length > 0) next[field] = value;
      }
      // PR196-WHATSAPP-HEALTH (PR #196 4-D4): a save never marks the connector
      // connected; only a verified check does (WhatsAppConnector.smokeTest).
      // A save that changes the sending identity (provider, phoneNumberId,
      // fromNumber, or any credential other than the kept stored one) resets
      // an earlier verified status: it vouched for other credentials. The
      // write runs on this transaction, so it lands with the config or not at
      // all, and it records the sending number only, never the phoneNumberId
      // (4-D1). No row is created: none already reads as not connected.
      // Review SEC-WAH-1/CR-PR196-3: the reset runs after the config UPDATE,
      // so this transaction takes the business row before the status row, as
      // WhatsAppConnector's disconnect and its recording of a passed check do
      // (they lock the business row first); the opposite order could deadlock
      // with them. The connector also reads a check as verified only for the
      // config fingerprint it checked, so a check in flight across this save
      // never vouches for the new config.
      const same = (a: unknown, b: unknown) => (plain(a) || undefined) === (plain(b) || undefined);
      const identityChanged = (['provider', 'phoneNumberId', 'fromNumber', ...SENSITIVE_FIELDS] as const).some(
        (field) => !same(next[field], stored[field]),
      );
      await tx.business.update({
        where: { id: businessId },
        data: { metaData: { ...meta, whatsapp: encryptConfig(next) } },
      });
      if (identityChanged) {
        await tx.connectorStatus.updateMany({
          where: { businessId, connectorType: 'whatsapp' },
          data: { status: 'disconnected', connectedAt: null, connectedAccount: next.fromNumber || null },
        });
      }
    });
  }

  // ── Conversation persistence ───────────────────────────────────────────
  //
  // WhatsAppContact and WhatsAppMessage have existed in the schema, and the
  // manage drawer was written against exactly their shape, but nothing ever
  // created a row: inbound went to KeyInbox only, and the sole
  // whatsAppMessage.create in the codebase is guarded by a contact lookup that
  // could never succeed. Both tables were empty. These two writers are the
  // missing link — without them the drawer's endpoints return [] forever.
  //
  // Persistence must never break message handling, so every call is wrapped:
  // a failure here is logged and swallowed, never propagated to the webhook.

  /** Upsert the conversation row for a phone number and return its id. */
  private async upsertConversation(
    businessId: string,
    phoneNumber: string,
    opts: { displayName?: string | null; contactId?: string | null; snippet?: string | null; at?: Date },
  ): Promise<string | null> {
    const phone = this.normalizePhone(phoneNumber);
    if (!phone) return null;
    const at = opts.at ?? new Date();
    const snippet = opts.snippet ? opts.snippet.slice(0, 280) : null;
    try {
      const row = await this.prisma.client.whatsAppContact.upsert({
        where: { businessId_phoneNumber: { businessId, phoneNumber: phone } },
        create: {
          businessId,
          phoneNumber: phone,
          displayName: opts.displayName ?? null,
          contactId: opts.contactId ?? null,
          lastMessageAt: at,
          lastMessageSnippet: snippet,
        },
        update: {
          // Never overwrite a known name or CRM link with null.
          ...(opts.displayName ? { displayName: opts.displayName } : {}),
          ...(opts.contactId ? { contactId: opts.contactId } : {}),
          lastMessageAt: at,
          lastMessageSnippet: snippet,
        },
        select: { id: true },
      });
      return row.id;
    } catch (e) {
      this.logger.error(`Failed to upsert WhatsApp conversation: ${(e as Error).message}`);
      return null;
    }
  }

  /** Record one message against its conversation. */
  private async recordMessage(
    businessId: string,
    phoneNumber: string,
    data: {
      direction: 'INBOUND' | 'OUTBOUND';
      body?: string | null;
      status: string;
      displayName?: string | null;
      contactId?: string | null;
      templateName?: string | null;
      wamid?: string | null;
      errorMessage?: string | null;
      at?: Date;
    },
  ): Promise<void> {
    const at = data.at ?? new Date();
    const conversationId = await this.upsertConversation(businessId, phoneNumber, {
      displayName: data.displayName,
      contactId: data.contactId,
      snippet: data.body ?? data.templateName ?? null,
      at,
    });
    if (!conversationId) return;
    try {
      await this.prisma.client.whatsAppMessage.create({
        data: {
          businessId,
          whatsappContactId: conversationId,
          direction: data.direction,
          body: data.body ?? null,
          templateName: data.templateName ?? null,
          status: data.status,
          sentAt: data.direction === 'OUTBOUND' && data.status === 'SENT' ? at : null,
          wamid: data.wamid ?? null,
          errorMessage: data.errorMessage ?? null,
        },
      });
    } catch (e) {
      this.logger.error(`Failed to record WhatsApp message: ${(e as Error).message}`);
    }
  }

  // ── Queries backing the manage drawer ──────────────────────────────────

  /**
   * Whether WhatsApp is configured, and which number it sends from.
   *
   * R0-SEC2: phoneNumberId (what the shared webhook routes inbound by) and
   * operational coexistence/lock metadata are answered only to a member who may
   * write the config (`writer`, isConfigOwner), as GET .../config answers it;
   * anyone else sees the masked `{ connected, destination }` shape.
   */
  async getStatus(
    businessId: string,
    opts: { writer: true },
  ): Promise<
    | { connected: false; coexistence: WhatsAppCoexistenceStatus }
    | {
        connected: true;
        destination: { id: string; platformId: string; displayName: string | null };
        coexistence: WhatsAppCoexistenceStatus;
      }
  >;
  async getStatus(
    businessId: string,
    opts?: { writer?: boolean },
  ): Promise<
    | { connected: false; coexistence?: WhatsAppCoexistenceStatus }
    | {
        connected: true;
        destination: { id: string; platformId: string; displayName: string | null };
        coexistence?: WhatsAppCoexistenceStatus;
      }
  >;
  async getStatus(businessId: string, opts: { writer?: boolean } = {}) {
    const config = await this.getConfig(businessId);
    if (!opts.writer) {
      if (!config) return { connected: false as const };
      const platformId = config.fromNumber ?? '';
      return {
        connected: true as const,
        destination: {
          id: `${businessId}:whatsapp`,
          platformId,
          displayName: config.fromNumber ?? null,
        },
      };
    }
    const lock = evaluateWhatsAppOutboundLock({
      provider: config?.provider ?? 'meta',
      envOutboundLocked: process.env.WHATSAPP_OUTBOUND_LOCKED,
      tenantOutboundLocked: config?.outboundLocked,
    });
    const coexistence: WhatsAppCoexistenceStatus = {
      outboundLocked: lock.blocked,
      lockCode: lock.code,
      lockReason: lock.reason,
      smbEchoesSupported: true,
      voiceNotesSupported: true,
      supportedMediaTypes: ['text', 'audio', 'image', 'document', 'contacts', 'interactive'],
    };
    if (!config) return { connected: false as const, coexistence };
    const phoneNumberId = config.phoneNumberId;
    const platformId = phoneNumberId ?? config.fromNumber ?? '';
    return {
      connected: true as const,
      destination: {
        id: `${businessId}:whatsapp`,
        platformId,
        displayName: config.fromNumber ?? phoneNumberId ?? null,
      },
      coexistence,
    };
  }

  async listConversations(businessId: string, limit = 100) {
    const rows = await this.prisma.client.whatsAppContact.findMany({
      where: { businessId },
      orderBy: { lastMessageAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
    return rows.map((r) => ({
      id: r.id,
      phoneNumber: r.phoneNumber,
      displayName: r.displayName ?? r.phoneNumber,
      contactId: r.contactId,
      lastMessageAt: r.lastMessageAt,
      lastMessageSnippet: r.lastMessageSnippet,
    }));
  }

  /**
   * One conversation with its messages.
   *
   * `withinWindow` is WhatsApp's 24-hour customer-service window: outside it
   * Meta rejects anything but an approved template, so the drawer uses this to
   * decide whether free-text reply is allowed.
   */
  async getConversation(businessId: string, conversationId: string) {
    const row = await this.prisma.client.whatsAppContact.findFirst({
      where: { id: conversationId, businessId },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 200 } },
    });
    if (!row) return null;
    const lastInbound = [...row.messages].reverse().find((m) => m.direction === 'INBOUND');
    const withinWindow = lastInbound
      ? Date.now() - new Date(lastInbound.createdAt).getTime() < 24 * 60 * 60 * 1000
      : false;
    return {
      id: row.id,
      phoneNumber: row.phoneNumber,
      displayName: row.displayName ?? row.phoneNumber,
      contactId: row.contactId,
      withinWindow,
      messages: row.messages.map((m) => ({
        id: m.id,
        direction: m.direction as 'INBOUND' | 'OUTBOUND',
        body: m.body,
        templateName: m.templateName,
        status: m.status,
        scheduledAt: m.scheduledAt,
        sentAt: m.sentAt,
        createdAt: m.createdAt,
        errorMessage: m.errorMessage,
      })),
    };
  }

  /**
   * Approved message templates from Meta.
   *
   * Returns `{ templates: [], error }` rather than throwing: the drawer renders
   * the conversation list even when template lookup fails, and templates are
   * unavailable by design on the twilio and mock providers.
   */
  async listTemplates(businessId: string): Promise<{ templates: WhatsAppTemplateSummary[]; error?: string }> {
    const config = await this.getConfig(businessId);
    if (!config) return { templates: [], error: 'WhatsApp not configured' };
    if (config.provider !== 'meta') {
      return { templates: [], error: `Templates are only available on the Meta provider (configured: ${config.provider})` };
    }
    const wabaId = (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim();
    if (!wabaId) return { templates: [], error: 'WHATSAPP_BUSINESS_ACCOUNT_ID is not set' };
    if (!config.accessToken) return { templates: [], error: 'No access token configured' };

    try {
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(wabaId)}/message_templates?limit=100`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${config.accessToken}` } });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        return { templates: [], error: `Meta API ${res.status}: ${detail.slice(0, 200)}` };
      }
      const json = (await res.json()) as { data?: MetaTemplate[] };
      const templates = (json.data ?? [])
        .filter((t) => (t.status ?? 'APPROVED').toUpperCase() === 'APPROVED')
        .map((t) => ({
          name: t.name,
          language: t.language,
          category: t.category,
          variableCount: countTemplateVariables(t),
        }));
      return { templates };
    } catch (e) {
      return { templates: [], error: (e as Error).message };
    }
  }

  async sendMessage(businessId: string, message: WhatsAppMessage): Promise<{ success: boolean; error?: string; messageId?: string }> {
    const config = await this.getConfig(businessId);
    if (!config) {
      this.logger.warn(`No WhatsApp config for business ${businessId}`);
      return { success: false, error: 'WhatsApp not configured' };
    }

    // Normalize phone number
    const to = this.normalizePhone(message.to);
    if (!to) {
      return { success: false, error: 'Invalid phone number' };
    }

    // Result is computed first, then recorded, so the conversation history
    // shows failed sends too — a message that never left is exactly what
    // someone opening the drawer needs to see.
    const result = await this.dispatchToProvider(config, to, message);

    await this.recordMessage(businessId, to, {
      direction: 'OUTBOUND',
      body: message.body ?? null,
      status: result.success ? 'SENT' : 'FAILED',
      templateName: message.templateName ?? null,
      wamid: result.messageId ?? null,
      errorMessage: result.success ? null : (result.error ?? null),
    });

    return result;
  }

  /**
   * The provider call on its own, with no persistence.
   *
   * Split out so `sendMessage` (which writes its own history row) and the
   * drawer's send path (which already created a row to update) can share one
   * dispatch without either double-recording the same message.
   */
  private async dispatchToProvider(
    config: WhatsAppConfig,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ success: boolean; error?: string; messageId?: string }> {
    const lock = evaluateWhatsAppOutboundLock({
      provider: config.provider,
      envOutboundLocked: process.env.WHATSAPP_OUTBOUND_LOCKED,
      tenantOutboundLocked: config.outboundLocked,
    });
    if (lock.blocked) {
      this.logger.warn(`Blocked outbound WhatsApp send to ${to}: ${lock.code}`);
      return { success: false, error: `${lock.code}: ${lock.reason}` };
    }

    try {
      if (config.provider === 'mock') {
        this.logger.log(`[MOCK WhatsApp] To: ${to}, Body: ${message.body.slice(0, 100)}`);
        return { success: true };
      }
      if (config.provider === 'twilio') return await this.sendViaTwilio(config, to, message);
      if (config.provider === 'meta') return await this.sendViaMeta(config, to, message);
      return { success: false, error: 'Unknown provider' };
    } catch (e) {
      this.logger.error(`Failed to send WhatsApp message: ${(e as Error).message}`);
      return { success: false, error: (e as Error).message };
    }
  }

  /**
   * UK-02 — KEY Grounded WhatsApp Reply Drafter (Deterministic-First).
   *
   * Inspects the tenant's WhatsApp thread, enforces the B02 universal DNC &
   * consent guard fail-closed, checks the Meta 24h window, and synthesizes a
   * concise, grounded reply backed by live CRM invoices and upcoming bookings
   * with zero mandatory LLM call latency or spend.
   */
  async draftGroundedReply(
    businessId: string,
    conversationId: string,
    intentHint?: string,
  ): Promise<WhatsAppGroundedDraftResult | null> {
    return this.messagingDelegate.draftGroundedReply(businessId, conversationId, intentHint);
  }

  /**
   * Send or schedule from the manage drawer.
   *
   * Returns the history row's id and status so the drawer can render the
   * message immediately, including when the send failed.
   */
  async sendFromDrawer(
    businessId: string,
    input: {
      toPhone: string;
      contactId?: string;
      body?: string;
      templateName?: string;
      templateLanguage?: string;
      templateParams?: string[];
      scheduledAt?: string;
    },
  ): Promise<{ id: string; status: string; error?: string }> {
    return this.messagingDelegate.sendFromDrawer(businessId, input);
  }

  /** Deliver an existing history row and fold the outcome back into it. */
  private async deliverRow(
    businessId: string,
    messageId: string,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ status: string; error?: string }> {
    return this.messagingDelegate.deliverRow(businessId, messageId, to, message);
  }

  /**
   * Send messages whose scheduled time has arrived.
   *
   * Without this the drawer's "schedule" control would write a SCHEDULED row
   * that nothing ever delivers — a button that appears to work and silently
   * does nothing, which is the failure mode this module already had once.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  // V1-24b: the scheduled entry point. It returns first when schedulers are
  // off (DISABLE_SCHEDULERS, KF_DISABLE_SCHEDULERS, or NODE_ENV=test without
  // ENABLE_SCHEDULERS_IN_TEST); the work below stays callable directly.
  async dispatchScheduledTick(): Promise<void> {
    if (schedulersDisabled()) return;
    await this.dispatchScheduled();
  }

  async dispatchScheduled(): Promise<void> {
    const due = await this.prisma.client.whatsAppMessage.findMany({
      where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } },
      include: { whatsappContact: { select: { phoneNumber: true } } },
      take: 50,
      orderBy: { scheduledAt: 'asc' },
    });
    for (const msg of due) {
      // Claim the row first so a second instance of this cron cannot send the
      // same message twice; the count tells us whether we won the claim.
      const claimed = await this.prisma.client.whatsAppMessage.updateMany({
        where: { id: msg.id, status: 'SCHEDULED' },
        data: { status: 'SENDING' },
      });
      if (claimed.count === 0) continue;
      // One row must never abort the batch or strand itself in SENDING: a throw
      // here (bad stored data, provider error, config lookup) is caught, the row
      // is marked FAILED, and the loop moves on to the other tenants' messages.
      try {
        await runForTenant(msg.businessId, () =>
          this.deliverRow(msg.businessId, msg.id, msg.whatsappContact.phoneNumber, {
            to: msg.whatsappContact.phoneNumber,
            body: msg.body ?? '',
            templateName: msg.templateName ?? undefined,
            templateData: toTemplateData(msg.templateParams as string[] | null),
          }),
        );
      } catch (e) {
        this.logger.error(`Scheduled WhatsApp ${msg.id} failed to dispatch: ${(e as Error).message}`);
        await this.prisma.client.whatsAppMessage
          .update({
            where: { id: msg.id },
            data: { status: 'FAILED', errorMessage: ((e as Error).message ?? 'dispatch failed').slice(0, 500) },
          })
          .catch(() => undefined);
      }
    }
  }

  private async sendViaTwilio(
    config: WhatsAppConfig,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ success: boolean; error?: string; messageId?: string }> {
    return this.messagingDelegate.sendViaTwilio(config, to, message);
  }

  private async sendViaMeta(
    config: WhatsAppConfig,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ success: boolean; error?: string; messageId?: string }> {
    return this.messagingDelegate.sendViaMeta(config, to, message);
  }

  private normalizePhone(phone: string): string | null {
    const cleaned = phone
      .replace(/^whatsapp:/i, '')
      .replace(/\s/g, '')
      .replace(/[-()]/g, '');
    if (cleaned.startsWith('+')) return cleaned;
    if (cleaned.startsWith('1') && cleaned.length === 11) return `+${cleaned}`;
    if (cleaned.length === 10) return `+1${cleaned}`;
    if (cleaned.length === 7) return null; // Too short
    return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  }

  /**
   * Wave 4C (D06): Persists an outbound WhatsApp message into the PostgreSQL transactional outbox
   * BEFORE provider dispatch so process crashes or transient Meta/Twilio 5xx errors automatically
   * replay with exponential backoff instead of losing customer notifications.
   */
  async enqueueDurableMessage(
    businessId: string,
    message: WhatsAppMessage,
    opts?: { readonly eventType?: string; readonly aggregateId?: string; readonly maxAttempts?: number },
  ): Promise<{ success: boolean; queuedViaOutbox: boolean; error?: string; messageId?: string }> {
    return this.messagingDelegate.enqueueDurableMessage(businessId, message, opts);
  }

  async sendBookingConfirmation(
    businessId: string,
    contactPhone: string,
    contactName: string,
    serviceName: string,
    date: string,
    time: string,
    bookingUrl?: string,
  ): Promise<{ success: boolean; error?: string }> {
    return this.messagingDelegate.sendBookingConfirmation(businessId, contactPhone, contactName, serviceName, date, time, bookingUrl);
  }

  async sendBookingReminder(
    businessId: string,
    contactPhone: string,
    contactName: string,
    serviceName: string,
    date: string,
    time: string,
  ): Promise<{ success: boolean; error?: string }> {
    return this.messagingDelegate.sendBookingReminder(businessId, contactPhone, contactName, serviceName, date, time);
  }

  async sendInvoiceReminder(
    businessId: string,
    contactPhone: string,
    contactName: string,
    invoiceNumber: string,
    amount: number,
    currency: string,
    payUrl?: string,
  ): Promise<{ success: boolean; error?: string }> {
    return this.messagingDelegate.sendInvoiceReminder(businessId, contactPhone, contactName, invoiceNumber, amount, currency, payUrl);
  }

  /**
   * Consumer for UH-06 inbound WhatsApp voice notes (RR-DEAD-EVENT-CENSUS).
   * Logs structured transcription-policy eligibility without triggering unbudgeted spend.
   */
  @OnEvent('whatsapp.voice_note.received')
  handleVoiceNoteReceived(payload: {
    businessId: string;
    messageId?: string;
    transcriptionAllowed?: boolean;
    estimatedCostMicroUsd?: number;
  }): void {
    this.logger.log(
      `[UH-06] WhatsApp voice note queued business=${payload.businessId} messageId=${payload.messageId ?? 'unknown'} allowed=${Boolean(payload.transcriptionAllowed)} estMicroUsd=${payload.estimatedCostMicroUsd ?? 0}`,
    );
  }

  /**
   * Consumer for UH-06 Meta smb_message_echoes captures (RR-DEAD-EVENT-CENSUS).
   * Records structured coexistence echo telemetry for CRM timeline observability.
   */
  @OnEvent('whatsapp.coexistence.echo_captured')
  handleCoexistenceEchoCaptured(payload: {
    businessId: string;
    wamid?: string;
    mediaType?: string;
  }): void {
    this.logger.log(
      `[UH-06] WhatsApp coexistence echo captured business=${payload.businessId} wamid=${payload.wamid ?? 'unknown'} mediaType=${payload.mediaType ?? 'text'}`,
    );
  }
}
