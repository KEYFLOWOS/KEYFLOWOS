/**
 * B02 — Universal Fail-Closed Do-Not-Contact (DNC) & Consent Choke Point.
 *
 * Enforces `Contact.doNotContact` AND revoked `ConsentRecord` entries uniformly across
 * 1:1 messaging (`AiMessageSenderService` / `CommunicationsService`) and inbox replies
 * (`KeyInboxReplySenderService`), so neither staff nor KEY AI can bypass suppression.
 *
 * Security invariants:
 *  - `contact.doNotContact === true` ALWAYS blocks outbound dispatch (`CONTACT_DO_NOT_CONTACT`).
 *  - A latest `ConsentRecord` with `status === 'revoked'` on the target channel (or `'all'`)
 *    blocks outbound dispatch (`CONSENT_REVOKED`).
 *  - Real DB lookup errors fail CLOSED (`DNC_LOOKUP_FAILED`) so transient failures never
 *    leak messages to suppressed contacts.
 */
import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');

export const CONTACT_DO_NOT_CONTACT_CODE = 'CONTACT_DO_NOT_CONTACT';
export const CONSENT_REVOKED_CODE = 'CONSENT_REVOKED';
export const DNC_LOOKUP_FAILED_CODE = 'DNC_LOOKUP_FAILED';

export interface DncGuardDbClient {
  contact?: {
    findFirst?: (args: {
      where: { id: string; businessId: string; deletedAt?: null };
      select: { id: true; doNotContact: true };
    }) => Promise<{ id: string; doNotContact?: boolean | null } | null>;
  };
  consentRecord?: {
    findFirst?: (args: {
      where: {
        businessId: string;
        contactId: string;
        channel?: { in: string[] };
        consentType?: { in: string[] };
      };
      orderBy: { recordedAt: 'desc' };
      select: { status: true; channel: true; consentType: true };
    }) => Promise<{ status: string; channel?: string; consentType?: string } | null>;
  };
}

export interface OutboundDncCheckInput {
  businessId: string;
  contactId?: string | null;
  channel: string;
  /** Optional already-loaded contact snapshot to avoid a redundant query. */
  contactSnapshot?: { doNotContact?: boolean | null } | null;
}

export type OutboundDncDecision =
  | { allowed: true }
  | { allowed: false; code: string; reason: string };

export async function evaluateOutboundContactEligibility(
  client: DncGuardDbClient | null | undefined,
  input: OutboundDncCheckInput,
): Promise<OutboundDncDecision> {
  if (input.contactSnapshot?.doNotContact === true) {
    return {
      allowed: false,
      code: CONTACT_DO_NOT_CONTACT_CODE,
      reason: 'Contact is marked Do Not Contact (CONTACT_DO_NOT_CONTACT). Outbound send refused.',
    };
  }

  const contactId = typeof input.contactId === 'string' && input.contactId.trim().length > 0
    ? input.contactId.trim()
    : null;
  if (!contactId) {
    return { allowed: true };
  }

  const normalizedChannel = (input.channel || '').trim().toLowerCase();

  try {
    if (input.contactSnapshot === undefined && typeof client?.contact?.findFirst === 'function') {
      const contact = await client.contact.findFirst({
        where: { id: contactId, businessId: input.businessId, deletedAt: null },
        select: { id: true, doNotContact: true },
      });
      if (contact?.doNotContact === true) {
        return {
          allowed: false,
          code: CONTACT_DO_NOT_CONTACT_CODE,
          reason: 'Contact is marked Do Not Contact (CONTACT_DO_NOT_CONTACT). Outbound send refused.',
        };
      }
    }

    if (typeof client?.consentRecord?.findFirst === 'function') {
      const channels = normalizedChannel && normalizedChannel !== 'all'
        ? [normalizedChannel, 'all']
        : ['all'];
      const latestConsent = await client.consentRecord.findFirst({
        where: {
          businessId: input.businessId,
          contactId,
          channel: { in: channels },
          consentType: { in: ['marketing', 'all'] },
        },
        orderBy: { recordedAt: 'desc' },
        select: { status: true, channel: true, consentType: true },
      });
      if (latestConsent?.status === 'revoked') {
        return {
          allowed: false,
          code: CONSENT_REVOKED_CODE,
          reason: `Contact has revoked ${normalizedChannel || 'outbound'} consent (${CONSENT_REVOKED_CODE}). Outbound send refused.`,
        };
      }
    }

    return { allowed: true };
  } catch (__nfErr) { __kfNfLogger.warn(`[outbound-dnc-guard] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return {
      allowed: false,
      code: DNC_LOOKUP_FAILED_CODE,
      reason: 'Unable to verify Do Not Contact / consent status (fail-closed). Outbound send refused.',
    };
  }
}
