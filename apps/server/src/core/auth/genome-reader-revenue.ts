import { logNonFatalError } from '../observability/non-fatal-error';
import { LEVEL_RANK, memberModuleLevel, rankOf } from '../authority/module-vocabulary';
import type { PrismaService } from '../prisma/prisma.service';
import { getCurrentBusinessId, runForTenant } from '../tenant/tenant-context';

/** Who reads the genome: the authenticated user ({ id, role } as AuthMiddleware attaches it), or none. */
export type GenomeReader = { id?: string; role?: string } | undefined;

/**
 * D-128 / D-100: the reader's revenue level in `businessId`, read by ModuleScopeGuard's rule:
 * SUPER_ADMIN passes; else the membership's explicit scope map (a missing key being 'none') or its
 * role's defaults. No reader, or no membership, is 'none': the finance rows fail closed.
 */
export async function genomeReaderRevenueLevel(
  prisma: PrismaService,
  businessId: string,
  reader: GenomeReader,
): Promise<string> {
  if (reader?.role === 'SUPER_ADMIN') return 'admin';
  if (!reader?.id) return 'none';
  // D-238 (round 3): a reader passed by id alone (a KEY tool's actor, a socket) is read with its platform role, so a
  // SUPER_ADMIN is not taken for a non-member.
  if (reader.role === undefined) {
    let platformRole: string | undefined;
    try {
      const user = await prisma.client.user?.findUnique({
        where: { id: reader.id },
        select: { role: true, deletedAt: true, bannedAt: true },
      });
      platformRole = user && !user.deletedAt && !user.bannedAt ? user.role : undefined;
    } catch (__nfErr) {
      logNonFatalError('genome-finance-scope', __nfErr);
      platformRole = undefined;
    }
    if (platformRole === 'SUPER_ADMIN') return 'admin';
  }
  if (!businessId || !businessId.trim()) return 'none';
  const readMembership = () =>
    prisma.client.membership.findUnique({
      where: { userId_businessId: { userId: reader.id!, businessId } },
      select: { role: true, permissionScopes: true },
    });
  const membership = getCurrentBusinessId()
    ? await readMembership()
    : await runForTenant(businessId, readMembership);
  if (!membership) return 'none';
  return memberModuleLevel(membership, 'revenue');
}

/** Whether `reader` reads revenue in `businessId` (D-100), by genomeReaderRevenueLevel. */
export async function genomeReaderReadsRevenue(
  prisma: PrismaService,
  businessId: string,
  reader: GenomeReader,
): Promise<boolean> {
  return rankOf(await genomeReaderRevenueLevel(prisma, businessId, reader)) >= LEVEL_RANK.read;
}
