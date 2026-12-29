/**
 * UH-06 — WhatsApp Business Cloud API Coexistence, Voice-Note Cost Policy,
 * & D-384 Outbound Delivery Safety Lock.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module (no `node:*` imports).
 *
 * Design guarantees (zero paper green):
 *   - Parses Meta Cloud API webhooks across BOTH `messages` (customer -> business)
 *     and `smb_message_echoes` (business owner's physical WhatsApp Business phone -> customer)
 *     with full support for text, voice notes (`audio`), receipt images (`image`),
 *     documents (`document`), and shared contacts (`contacts`).
 *   - Enforces deterministic voice-note audio MIME, size/duration caps, and
 *     integer micro-USD transcription cost accounting (zero float drift) with
 *     fail-closed budget & `LLM_DISABLED` checks.
 *   - Enforces the D-384 outbound safety lock fail-closed before any real provider
 *     API call (`meta` / `twilio`), while keeping `mock` provider testable.
 */

export const WHATSAPP_VOICE_MAX_DURATION_SEC = 600; // 10 minutes
export const WHATSAPP_VOICE_MAX_BYTES = 16 * 1024 * 1024; // 16 MB (Meta Cloud API media cap)
export const WHATSAPP_VOICE_COST_MICRO_USD_PER_SEC = 100; // $0.006 / minute = 100 micro-USD / sec
export const WHATSAPP_VOICE_DEFAULT_MONTHLY_BUDGET_MICRO_USD = 5_000_000; // $5.00 / month default cap

export const WHATSAPP_SUPPORTED_VOICE_MIMES: readonly string[] = [
  'audio/ogg',
  'audio/ogg; codecs=opus',
  'audio/opus',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/wav',
  'audio/webm',
];

export type WhatsAppCoexistenceEventKind = 'customer_inbound' | 'smb_phone_echo';

export type WhatsAppNormalizedMessageType =
  | 'text'
  | 'audio'
  | 'image'
  | 'document'
  | 'contacts'
  | 'interactive'
  | 'unsupported';

export interface WhatsAppMediaAttachmentRef {
  readonly mediaId: string;
  readonly mimeType: string;
  readonly sha256?: string | null;
  readonly filename?: string | null;
  readonly caption?: string | null;
  readonly isVoiceNote: boolean;
  readonly durationSec?: number | null;
  readonly sizeBytes?: number | null;
}

export interface ParsedMetaCoexistenceEvent {
  readonly kind: WhatsAppCoexistenceEventKind;
  readonly phoneNumberId: string;
  readonly displayPhoneNumber: string | null;
  readonly externalId: string;
  /** Always the customer's phone number (message.from on inbound, echo.to on smb_message_echoes). */
  readonly customerPhone: string;
  readonly senderName?: string;
  readonly messageType: WhatsAppNormalizedMessageType;
  readonly body: string;
  readonly media: WhatsAppMediaAttachmentRef | null;
  readonly receivedAt: Date | undefined;
}

export interface VoiceNoteTranscriptionDecision {
  readonly allowed: boolean;
  readonly reasonCode:
    | 'ALLOWED'
    | 'LLM_DISABLED'
    | 'UNSUPPORTED_AUDIO_MIME'
    | 'DURATION_EXCEEDED'
    | 'SIZE_EXCEEDED'
    | 'MONTHLY_BUDGET_EXCEEDED';
  readonly estimatedCostMicroUsd: number;
  readonly billedDurationSec: number;
  readonly remainingBudgetMicroUsd: number;
}

export interface OutboundLockEvaluation {
  readonly blocked: boolean;
  readonly code: 'ALLOWED' | 'WHATSAPP_OUTBOUND_LOCKED_ENV' | 'WHATSAPP_OUTBOUND_LOCKED_TENANT';
  readonly reason: string | null;
}

export interface WhatsAppCoexistenceStatus {
  readonly outboundLocked: boolean;
  readonly lockCode: OutboundLockEvaluation['code'];
  readonly lockReason: string | null;
  readonly smbEchoesSupported: true;
  readonly voiceNotesSupported: true;
  readonly supportedMediaTypes: readonly WhatsAppNormalizedMessageType[];
}

interface RawMetaMessage {
  id?: unknown;
  from?: unknown;
  to?: unknown;
  timestamp?: unknown;
  type?: unknown;
  text?: { body?: unknown };
  audio?: { id?: unknown; mime_type?: unknown; sha256?: unknown; voice?: unknown; duration?: unknown; file_size?: unknown };
  image?: { id?: unknown; mime_type?: unknown; sha256?: unknown; caption?: unknown };
  document?: { id?: unknown; mime_type?: unknown; sha256?: unknown; filename?: unknown; caption?: unknown };
  interactive?: { button_reply?: { title?: unknown }; list_reply?: { title?: unknown } };
  contacts?: Array<{ name?: { formatted_name?: unknown }; phones?: Array<{ phone?: unknown }> }>;
}

interface RawMetaChange {
  field?: unknown;
  value?: {
    metadata?: {
      phone_number_id?: unknown;
      display_phone_number?: unknown;
    };
    contacts?: Array<{ profile?: { name?: unknown }; wa_id?: unknown }>;
    messages?: RawMetaMessage[];
    message_echoes?: RawMetaMessage[];
  };
}

interface RawMetaWebhookBody {
  entry?: Array<{ changes?: RawMetaChange[] }>;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === 'string') {
    const t = value.trim();
    return t.length > 0 ? t : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asPositiveNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function parseMetaTimestamp(raw: unknown): Date | undefined {
  const sec = asPositiveNumber(raw);
  if (sec === null) return undefined;
  return new Date(sec * 1000);
}

function normalizeMetaMessageContent(msg: RawMetaMessage): {
  messageType: WhatsAppNormalizedMessageType;
  body: string;
  media: WhatsAppMediaAttachmentRef | null;
} {
  const declaredType = asNonEmptyString(msg.type)?.toLowerCase();

  const textBody = asNonEmptyString(msg.text?.body);
  if (textBody && (!declaredType || declaredType === 'text')) {
    return { messageType: 'text', body: textBody, media: null };
  }

  if (declaredType === 'audio' || msg.audio) {
    const mediaId = asNonEmptyString(msg.audio?.id) ?? 'unknown_audio';
    const mimeType = asNonEmptyString(msg.audio?.mime_type) ?? 'audio/ogg; codecs=opus';
    const isVoiceNote = msg.audio?.voice !== false;
    const durationSec = asPositiveNumber(msg.audio?.duration);
    const sizeBytes = asPositiveNumber(msg.audio?.file_size);
    const label = isVoiceNote ? 'Voice note' : 'Audio clip';
    const durationLabel = durationSec ? ` (${Math.round(durationSec)}s)` : '';
    return {
      messageType: 'audio',
      body: `[${label}${durationLabel}: ${mimeType}]`,
      media: {
        mediaId,
        mimeType,
        sha256: asNonEmptyString(msg.audio?.sha256),
        filename: null,
        caption: null,
        isVoiceNote,
        durationSec,
        sizeBytes,
      },
    };
  }

  if (declaredType === 'image' || msg.image) {
    const mediaId = asNonEmptyString(msg.image?.id) ?? 'unknown_image';
    const mimeType = asNonEmptyString(msg.image?.mime_type) ?? 'image/jpeg';
    const caption = asNonEmptyString(msg.image?.caption);
    return {
      messageType: 'image',
      body: caption ? `[Image: ${caption}]` : `[Image attachment: ${mimeType}]`,
      media: {
        mediaId,
        mimeType,
        sha256: asNonEmptyString(msg.image?.sha256),
        filename: null,
        caption,
        isVoiceNote: false,
      },
    };
  }

  if (declaredType === 'document' || msg.document) {
    const mediaId = asNonEmptyString(msg.document?.id) ?? 'unknown_document';
    const mimeType = asNonEmptyString(msg.document?.mime_type) ?? 'application/pdf';
    const filename = asNonEmptyString(msg.document?.filename) ?? 'document';
    const caption = asNonEmptyString(msg.document?.caption);
    return {
      messageType: 'document',
      body: caption ? `[Document: ${filename}] ${caption}` : `[Document: ${filename}]`,
      media: {
        mediaId,
        mimeType,
        sha256: asNonEmptyString(msg.document?.sha256),
        filename,
        caption,
        isVoiceNote: false,
      },
    };
  }

  if (declaredType === 'interactive' || msg.interactive) {
    const title =
      asNonEmptyString(msg.interactive?.button_reply?.title) ??
      asNonEmptyString(msg.interactive?.list_reply?.title) ??
      '[Interactive reply]';
    return { messageType: 'interactive', body: title, media: null };
  }

  if (declaredType === 'contacts' || (Array.isArray(msg.contacts) && msg.contacts.length > 0)) {
    const names = (msg.contacts ?? [])
      .map((c) => asNonEmptyString(c.name?.formatted_name))
      .filter((n): n is string => Boolean(n));
    return {
      messageType: 'contacts',
      body: names.length > 0 ? `[Shared contact: ${names.join(', ')}]` : '[Shared contact card]',
      media: null,
    };
  }

  return {
    messageType: textBody ? 'text' : 'unsupported',
    body: textBody ?? '',
    media: null,
  };
}

/**
 * Parses ALL Meta Cloud API events in a webhook envelope — supporting both
 * standard customer inbound `messages` and WhatsApp Business App Coexistence
 * `smb_message_echoes` (human-phone replies sent by the owner outside KEYFLOW OS).
 */
export function parseMetaCoexistenceWebhook(rawBody: unknown): ParsedMetaCoexistenceEvent[] {
  const body = rawBody as RawMetaWebhookBody | null | undefined;
  if (!body || !Array.isArray(body.entry)) return [];

  const events: ParsedMetaCoexistenceEvent[] = [];

  for (const entry of body.entry) {
    if (!entry || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      const value = change?.value;
      if (!value) continue;
      const phoneNumberId = asNonEmptyString(value.metadata?.phone_number_id);
      if (!phoneNumberId) continue;
      const displayPhoneNumber = asNonEmptyString(value.metadata?.display_phone_number);
      const field = asNonEmptyString(change.field)?.toLowerCase() ?? 'messages';

      // Case 1: WhatsApp Business App Coexistence — owner sent a message from their phone
      if (field === 'smb_message_echoes' || Array.isArray(value.message_echoes)) {
        const echoes = Array.isArray(value.message_echoes) ? value.message_echoes : [];
        for (const echo of echoes) {
          const customerPhone = asNonEmptyString(echo.to);
          const externalId = asNonEmptyString(echo.id);
          if (!customerPhone || !externalId) continue;
          const normalized = normalizeMetaMessageContent(echo);
          events.push({
            kind: 'smb_phone_echo',
            phoneNumberId,
            displayPhoneNumber,
            externalId,
            customerPhone,
            messageType: normalized.messageType,
            body: normalized.body,
            media: normalized.media,
            receivedAt: parseMetaTimestamp(echo.timestamp),
          });
        }
        continue;
      }

      // Case 2: Standard customer inbound message(s)
      const messages = Array.isArray(value.messages) ? value.messages : [];
      const contactByWaId = new Map<string, string>();
      if (Array.isArray(value.contacts)) {
        for (const c of value.contacts) {
          const waId = asNonEmptyString(c.wa_id);
          const profileName = asNonEmptyString(c.profile?.name);
          if (waId && profileName) contactByWaId.set(waId, profileName);
        }
      }
      const fallbackContactName = asNonEmptyString(value.contacts?.[0]?.profile?.name) ?? undefined;

      for (const msg of messages) {
        const customerPhone = asNonEmptyString(msg.from);
        const externalId = asNonEmptyString(msg.id);
        if (!customerPhone) continue;
        const normalized = normalizeMetaMessageContent(msg);
        events.push({
          kind: 'customer_inbound',
          phoneNumberId,
          displayPhoneNumber,
          externalId: externalId ?? `wa_in_${phoneNumberId}_${customerPhone}_${msg.timestamp ?? '0'}`,
          customerPhone,
          senderName: contactByWaId.get(customerPhone) ?? fallbackContactName,
          messageType: normalized.messageType,
          body: normalized.body,
          media: normalized.media,
          receivedAt: parseMetaTimestamp(msg.timestamp),
        });
      }
    }
  }

  return events;
}

/**
 * Deterministic voice-note transcription policy & integer micro-USD cost gate.
 * Prevents runaway STT spend and respects `LLM_DISABLED=1` deterministically.
 */
export function evaluateVoiceNoteTranscriptionPolicy(params: {
  readonly mimeType: string;
  readonly durationSec?: number | null;
  readonly sizeBytes?: number | null;
  readonly llmDisabled?: boolean;
  readonly monthlySpentMicroUsd?: number;
  readonly monthlyBudgetMicroUsd?: number;
}): VoiceNoteTranscriptionDecision {
  const budget = Math.max(
    0,
    Math.trunc(params.monthlyBudgetMicroUsd ?? WHATSAPP_VOICE_DEFAULT_MONTHLY_BUDGET_MICRO_USD),
  );
  const spent = Math.max(0, Math.trunc(params.monthlySpentMicroUsd ?? 0));
  const remaining = Math.max(0, budget - spent);

  const normalizedMime = params.mimeType.trim().toLowerCase();
  const baseMime = normalizedMime.split(';')[0]?.trim() ?? '';
  const mimeAllowed = WHATSAPP_SUPPORTED_VOICE_MIMES.some(
    (allowed) => allowed === normalizedMime || allowed.split(';')[0] === baseMime,
  );

  const billedDurationSec = Math.max(1, Math.ceil(params.durationSec ?? 30));
  const estimatedCostMicroUsd = billedDurationSec * WHATSAPP_VOICE_COST_MICRO_USD_PER_SEC;

  if (params.llmDisabled) {
    return {
      allowed: false,
      reasonCode: 'LLM_DISABLED',
      estimatedCostMicroUsd,
      billedDurationSec,
      remainingBudgetMicroUsd: remaining,
    };
  }

  if (!mimeAllowed) {
    return {
      allowed: false,
      reasonCode: 'UNSUPPORTED_AUDIO_MIME',
      estimatedCostMicroUsd: 0,
      billedDurationSec: 0,
      remainingBudgetMicroUsd: remaining,
    };
  }

  if (params.durationSec != null && params.durationSec > WHATSAPP_VOICE_MAX_DURATION_SEC) {
    return {
      allowed: false,
      reasonCode: 'DURATION_EXCEEDED',
      estimatedCostMicroUsd,
      billedDurationSec,
      remainingBudgetMicroUsd: remaining,
    };
  }

  if (params.sizeBytes != null && params.sizeBytes > WHATSAPP_VOICE_MAX_BYTES) {
    return {
      allowed: false,
      reasonCode: 'SIZE_EXCEEDED',
      estimatedCostMicroUsd,
      billedDurationSec,
      remainingBudgetMicroUsd: remaining,
    };
  }

  if (estimatedCostMicroUsd > remaining) {
    return {
      allowed: false,
      reasonCode: 'MONTHLY_BUDGET_EXCEEDED',
      estimatedCostMicroUsd,
      billedDurationSec,
      remainingBudgetMicroUsd: remaining,
    };
  }

  return {
    allowed: true,
    reasonCode: 'ALLOWED',
    estimatedCostMicroUsd,
    billedDurationSec,
    remainingBudgetMicroUsd: remaining - estimatedCostMicroUsd,
  };
}

/**
 * D-384 Outbound WhatsApp Delivery Safety Lock.
 * Blocks real outbound Meta/Twilio traffic fail-closed whenever the global env
 * lock (`WHATSAPP_OUTBOUND_LOCKED=true`) or per-tenant lock (`outboundLocked: true`)
 * is active. Mock provider remains permitted for local/CI tests.
 */
export function evaluateWhatsAppOutboundLock(params: {
  readonly provider: 'meta' | 'twilio' | 'mock';
  readonly envOutboundLocked?: string | boolean | null;
  readonly tenantOutboundLocked?: boolean | null;
}): OutboundLockEvaluation {
  if (params.provider === 'mock') {
    return { blocked: false, code: 'ALLOWED', reason: null };
  }

  const envLocked =
    params.envOutboundLocked === true ||
    (typeof params.envOutboundLocked === 'string' &&
      ['1', 'true', 'yes', 'locked'].includes(params.envOutboundLocked.trim().toLowerCase()));

  if (envLocked) {
    return {
      blocked: true,
      code: 'WHATSAPP_OUTBOUND_LOCKED_ENV',
      reason: 'Outbound WhatsApp delivery is locked by environment safety guard (D-384 / WHATSAPP_OUTBOUND_LOCKED).',
    };
  }

  if (params.tenantOutboundLocked === true) {
    return {
      blocked: true,
      code: 'WHATSAPP_OUTBOUND_LOCKED_TENANT',
      reason: 'Outbound WhatsApp delivery is locked for this workspace (read-only coexistence mode, D-384).',
    };
  }

  return { blocked: false, code: 'ALLOWED', reason: null };
}
