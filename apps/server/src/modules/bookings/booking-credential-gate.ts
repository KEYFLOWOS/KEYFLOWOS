import { ConflictException } from '@nestjs/common';
import { evaluateStaffCredentials, normalizeCapabilityCode } from '@keyflow/shared';
import type { PrismaService } from '../../core/prisma/prisma.service';

type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

/** ATLAS-E3: the 409 code a booking gets when its staff member lacks a required credential. */
export const CREDENTIAL_REQUIRED = 'CREDENTIAL_REQUIRED';

/** A booking write the credential gate judges: who, when, and what the service requires. */
export interface CredentialGateClaim {
  businessId: string;
  staffId?: string | null;
  start: Date;
  /** Service.requiredQualificationCodes as the caller read it; empty or missing = no gate. */
  requiredCredentialCodes: readonly string[] | null | undefined;
}

/** The server's own zone: what business hours read when Business.timezone is unknown. */
function serverZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * The zone the gate reads a booking's calendar day in. The same fallback business hours use
 * (BookingsService.businessZone, business-hours.util wallClock): Business.timezone when this
 * runtime can read it, else the server's zone, so the day the gate judges is the day the hours
 * check judged.
 */
export function credentialGateZone(timezone: string | null | undefined): string {
  if (!timezone) return serverZone();
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timezone }).resolvedOptions().timeZone ? timezone : serverZone();
  } catch {
    return serverZone();
  }
}

/** The required codes, normalised and de-duplicated. */
export function requiredCodesOf(codes: readonly string[] | null | undefined): string[] {
  return [...new Set((codes ?? []).map(normalizeCapabilityCode).filter((c) => c.length > 0))];
}

/**
 * ATLAS-E3 (LC-D57d E3, owner answer OQ1 = A, hard block): the one credential gate every booking
 * writer applies when a write takes a slot (BookingsService.assertSlotFree, the waitlist offer and
 * convert, the calendar write-back). Data drives it: no required codes, no gate, no read. With
 * codes, the staff member must hold each one, verified, not revoked or deleted, unexpired on the
 * booking start's calendar day in the business's zone (expiring on day D allows D); otherwise
 * 409 CREDENTIAL_REQUIRED naming only the codes. No staff member refuses too (fail closed).
 * `resolveTimeZone` is called only when there is something to judge.
 */
export async function assertBookingStaffCredentialed(
  db: Pick<PrismaTx, 'staffCredential'>,
  claim: CredentialGateClaim,
  resolveTimeZone: () => Promise<string | null | undefined>,
): Promise<void> {
  const required = requiredCodesOf(claim.requiredCredentialCodes);
  if (required.length === 0) return;
  if (!claim.staffId) {
    throw new ConflictException({
      statusCode: 409,
      code: CREDENTIAL_REQUIRED,
      message: 'This service must be booked with a staff member who holds its required credentials. Please choose a staff member.',
      blockingCodes: required,
    });
  }
  const staffId = claim.staffId;
  const rows = await db.staffCredential.findMany({
    where: {
      businessId: claim.businessId,
      staffMemberId: staffId,
      code: { in: required },
      deletedAt: null,
      revokedAt: null,
    },
    select: { code: true, expiresOn: true, verifiedAt: true },
  });
  const zone = credentialGateZone(await resolveTimeZone());
  const gate = evaluateStaffCredentials(
    staffId,
    rows.map((r) => ({ staffId, credentialCode: r.code, expiresAt: r.expiresOn, verified: r.verifiedAt !== null })),
    required,
    claim.start,
    30,
    zone,
  );
  if (!gate.eligible) {
    throw new ConflictException({
      statusCode: 409,
      code: CREDENTIAL_REQUIRED,
      message: 'The selected staff member does not hold a valid credential this service requires.',
      blockingCodes: gate.blockingCodes,
    });
  }
}
