import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { contactWhereBase } from './crm.helpers';
import { resolveCrmAccess, visibilityClause } from './crm-permissions.helper';
import {
  MIN_PHONE_DIGITS,
  normalizeEmail,
  normalizePhone,
  contactPhoneKey,
  contactPhoneRead,
  samePhoneKey,
  livePhoneHolderIds,
  livePhoneKeyHolderIds,
  phoneSearchKeys,
  type SamePhone,
} from '../../core/crm/crm-phone-key.util';

export {
  normalizeEmail,
  normalizePhone,
  contactPhoneKey,
  contactPhoneRead,
  samePhoneKey,
  livePhoneHolderIds,
  livePhoneKeyHolderIds,
  phoneSearchKeys,
  type SamePhone,
};

/**
 * The row holding `key`: the one stored with exactly this key first, else one holding the same
 * number (`samePhone`: the caller's reading under the business's country; the import preview
 * passes the one the create and the import use, WA-E164-SERVER review COR-E164-5).
 */
export function findPhoneKeyMatch<T extends { phoneNormalized: string | null }>(
  rows: readonly T[],
  key: string,
  samePhone: SamePhone,
): T | undefined {
  return rows.find((row) => row.phoneNormalized === key) ?? rows.find((row) => samePhone(row.phoneNormalized, key));
}

const DUPLICATE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  emailNormalized: true,
  phone: true,
  phoneNormalized: true,
} as const;

/**
 * The live contacts of a business holding one of `emails` (normalised, exact) or one of `phones`
 * (phone keys). A phone matches a contact holding the same number in any spelling
 * (`samePhone`: the reading under the business's country; CrmService.checkDuplicates passes the
 * one its create and import use, WA-E164-SERVER review COR-E164-5): candidates are the exact keys
 * plus the keys ending with the same last seven digits, then each is kept only when it is one
 * number with a phone asked for.
 *
 * With `actorUserId`, only contacts that member may open are read: both reads carry the M7
 * visibility clause GET contacts/:contactId applies (resolveCrmAccess + visibilityClause), as
 * CrmService.rejectContactIdentityTaken does. The answer names each holder (id, name, email,
 * phone, keys) and the id is a working key, so a holder the member is denied detail on (a
 * 'my book' STAFF, or a view-all STAFF against another member's PRIVATE row) is not matched here
 * either (SWP-CRM-SEARCH review SEC-CRMS-1). Callers with no actor (internal jobs) read the
 * whole tenant.
 */
export async function findExistingBulk(
  prisma: PrismaService,
  businessId: string,
  emails: string[],
  phones: string[],
  actorUserId: string | null | undefined,
  samePhone: SamePhone,
) {
  // The member's visibility, AND'd onto both reads (none for OWNER, SUPER_ADMIN or no actor).
  let visible: { AND?: Prisma.ContactWhereInput[] } = {};
  if (actorUserId && (emails.length > 0 || phones.length > 0)) {
    const access = await resolveCrmAccess(prisma, businessId, actorUserId);
    const visClause = visibilityClause(access, actorUserId);
    if (visClause) visible = { AND: [visClause as Prisma.ContactWhereInput] };
  }

  const existingByEmail = emails.length > 0
    ? await prisma.client.contact.findMany({
        where: { ...contactWhereBase(businessId), emailNormalized: { in: emails }, ...visible },
        select: DUPLICATE_SELECT,
      })
    : [];

  let existingByPhone: Array<typeof existingByEmail[number]> = [];
  if (phones.length > 0) {
    const tails = new Set<string>();
    for (const phone of phones) {
      const digits = phone.replace(/\D/g, '');
      if (digits.length >= MIN_PHONE_DIGITS) tails.add(digits.slice(-MIN_PHONE_DIGITS));
    }
    const candidates = await prisma.client.contact.findMany({
      where: {
        ...contactWhereBase(businessId),
        OR: [
          { phoneNormalized: { in: phones } },
          ...[...tails].map((tail) => ({ phoneNormalized: { endsWith: tail } })),
        ],
        ...visible,
      },
      select: DUPLICATE_SELECT,
    });
    existingByPhone = candidates.filter((row) => phones.some((phone) => row.phoneNormalized === phone || samePhone(row.phoneNormalized, phone)));
  }

  return { existingByEmail, existingByPhone };
}
