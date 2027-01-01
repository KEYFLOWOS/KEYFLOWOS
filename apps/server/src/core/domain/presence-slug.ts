import type { Prisma } from '@prisma/client';

/**
 * Pure presence draft slug-tracking helper extracted from
 * `modules/site/presence/presence.service.ts` (Wave 11 ARCH-DAG-02).
 * Zero imports from `apps/server/src/modules/` — cuts `identity -> site`.
 */
export const PRESENCE_SLUG_REGEX = /^[a-z0-9-]{1,64}$/;
export const REPLACED_SLUGS_KEY = 'replacedSlugs';
export const REPLACED_SLUGS_MAX = 20;

export function replacedSlugsOf(stored: Prisma.JsonValue | null | undefined): string[] {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return [];
  const list = (stored as Prisma.JsonObject)[REPLACED_SLUGS_KEY];
  return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : [];
}

export function draftPayloadFollowingBusinessSlug(
  stored: Prisma.JsonValue | null | undefined,
  businessSlug: string,
  previousBusinessSlug?: string | null,
): Prisma.InputJsonObject | undefined {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return undefined;
  const { slug: draftSlug, ...rest } = stored as Prisma.JsonObject;
  if (typeof draftSlug !== 'string' || draftSlug === businessSlug) return undefined;
  delete rest[REPLACED_SLUGS_KEY];
  const replaced = [...replacedSlugsOf(stored), draftSlug, previousBusinessSlug].filter(
    (s): s is string => typeof s === 'string' && s.length > 0 && s !== businessSlug,
  );
  const remembered = replaced
    .filter((s, i) => replaced.lastIndexOf(s) === i)
    .slice(-REPLACED_SLUGS_MAX);
  const carried = PRESENCE_SLUG_REGEX.test(businessSlug);
  return {
    ...rest,
    ...(carried ? { slug: businessSlug } : {}),
    [REPLACED_SLUGS_KEY]: remembered,
  } as Prisma.InputJsonObject;
}
