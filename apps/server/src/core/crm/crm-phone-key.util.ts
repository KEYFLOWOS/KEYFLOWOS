import type { PrismaService } from '../prisma/prisma.service';
import { contactWhereBase } from './crm.helpers';
import { contactPhoneForStorage, normalizeToE164, phoneKeyReadsAs, resolvePhoneCountry } from './crm-data-quality.util';

export function normalizeEmail(email?: string | null): string | null {
  return email ? email.trim().toLowerCase() : null;
}

export function normalizePhone(phone?: string | null): string | null {
  return phone ? phone.replace(/[^0-9+]/g, '') : null;
}

export function contactPhoneKey(phone?: string | null): string | null {
  const key = normalizePhone(phone);
  return key && /\d/.test(key) ? key : null;
}

export function contactPhoneRead(
  typed: string | null | undefined,
  country: string | null | undefined,
): { phone: string | null; phoneNormalized: string | null; e164: string | null; unreadable: boolean } {
  const read = contactPhoneForStorage(typed, country);
  return { phone: read.value, phoneNormalized: contactPhoneKey(read.value), e164: read.e164, unreadable: read.unreadable };
}

/** The fewest digits read as a phone number of their own (a national number). */
export const MIN_PHONE_DIGITS = 7;

export function samePhoneKey(a: string | null | undefined, b: string | null | undefined, country: string | null | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const readA = normalizeToE164(a, country);
  const readB = normalizeToE164(b, country);
  return readA.ok && readB.ok && !!readA.e164 && readA.e164 === readB.e164;
}

export type SamePhone = (storedKey: string | null, asked: string) => boolean;

export async function livePhoneHolderIds(
  client: Pick<PrismaService['client'], 'contact'>,
  businessId: string,
  e164: string,
  country: string | null | undefined,
  opts: { exceptId?: string; otherKeysOnly?: boolean } = {},
): Promise<string[]> {
  const tail = e164.replace(/\D/g, '').slice(-MIN_PHONE_DIGITS);
  if (tail.length < MIN_PHONE_DIGITS) return [];
  const rows = await client.contact.findMany({
    where: {
      ...contactWhereBase(businessId),
      phoneNormalized: opts.otherKeysOnly ? { endsWith: tail, not: e164 } : { endsWith: tail },
      ...(opts.exceptId ? { id: { not: opts.exceptId } } : {}),
    },
    select: { id: true, phoneNormalized: true },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  return rows.filter((row) => phoneKeyReadsAs(row.phoneNormalized, e164, country)).map((row) => row.id);
}

export async function livePhoneKeyHolderIds(
  client: Pick<PrismaService['client'], 'contact'>,
  businessId: string,
  read: { e164: string | null; phoneNormalized: string | null },
  country: string | null | undefined,
  opts: { exceptId?: string } = {},
): Promise<string[]> {
  if (read.e164) return livePhoneHolderIds(client, businessId, read.e164, country, { exceptId: opts.exceptId });
  if (!read.phoneNormalized) return [];
  const rows = await client.contact.findMany({
    where: {
      ...contactWhereBase(businessId),
      phoneNormalized: read.phoneNormalized,
      ...(opts.exceptId ? { id: { not: opts.exceptId } } : {}),
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  return rows.map((row) => row.id);
}

export function phoneSearchKeys(search: string, country?: string | null): string[] {
  const keys = new Set<string>();
  const normalized = normalizePhone(search);
  if (normalized) keys.add(normalized);
  const digits = search.replace(/\D/g, '');
  if (digits.length >= MIN_PHONE_DIGITS) {
    keys.add(digits);
    const read = normalizeToE164(search, country);
    const rules = resolvePhoneCountry(country);
    if (read.ok && read.e164 && rules?.callingCode && read.e164.startsWith(`+${rules.callingCode}`)) {
      const national = read.e164.slice(1 + rules.callingCode.length);
      const localWithoutArea =
        rules.areaCode && national.startsWith(rules.areaCode) ? national.slice(rules.areaCode.length) : null;
      for (const spelling of [national, rules.trunkPrefix ? `${rules.trunkPrefix}${national}` : null, localWithoutArea]) {
        if (spelling && spelling.length >= MIN_PHONE_DIGITS && phoneKeyReadsAs(spelling, read.e164, country)) keys.add(spelling);
      }
    }
  }
  return [...keys];
}
