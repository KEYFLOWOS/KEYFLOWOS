import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { LEVEL_RANK, memberModuleLevel, rankOf, type CanonicalModule } from './module-vocabulary';

export const cognitionMemoryLogger = new Logger('ReadersOwnCognitionMemory');

/** W1F-PERCEPTION-MODULE-SCOPE: whether a reader may read a module (at least 'read'). */
export type ModuleSight = (module: CanonicalModule) => boolean;

/** No member, no module (as KEY's standing context gives a turn with no member no figure, PR195-KEY-GATES). */
export const NO_MODULE_SIGHT: ModuleSight = () => false;

/**
 * W1F-PERCEPTION-MODULE-SCOPE review (SEC-W1FPMS-2, COR-W1FPMS-2): the sight of a turn whose modules were resolved
 * elsewhere (a staff position's, JobRolePolicyService.perceptionForPosition): exactly the modules named.
 */
export function moduleSightOf(modules: readonly string[]): ModuleSight {
  const named = new Set(modules);
  return (module) => named.has(module);
}

/**
 * W1F-PERCEPTION-MODULE-SCOPE (review SEC-W11FPS-3; D-71/D-146, D-57): the modules `reader` may read in `businessId`,
 * read as ModuleScopeGuard reads a membership (memberModuleLevel: its explicit permissionScopes, an array included,
 * else its role's defaults; an OWNER membership with an explicit map is bound by it, D-140). Membership is the rule
 * (D-104), as for KEY's standing context (keyContextSight): no reader, no membership (a SUPER_ADMIN who is no member,
 * a removed member), no client to read with, or a read that fails: no module (fail closed).
 */
export async function readersModuleSight(
  prisma: PrismaService | undefined,
  businessId: string,
  reader: string | null,
  logger: Pick<Logger, 'warn'> = cognitionMemoryLogger,
  logTag = 'promptMemory',
): Promise<ModuleSight> {
  if (!reader) return NO_MODULE_SIGHT;
  if (!prisma) {
    logger.warn(`[${logTag}][${businessId}] no database client: no membership read, the reader sees no module (wiring fault)`);
    return NO_MODULE_SIGHT;
  }
  try {
    const membership = await prisma.client.membership.findUnique({
      where: { userId_businessId: { userId: reader, businessId } },
      select: { role: true, permissionScopes: true },
    });
    if (!membership) return NO_MODULE_SIGHT;
    return (module) => rankOf(memberModuleLevel(membership, module)) >= LEVEL_RANK.read;
  } catch (err: unknown) {
    logger.warn(
      `[${logTag}][${businessId}] module scope read failed, no module's events read: ${err instanceof Error ? err.message : String(err)}`,
    );
    return NO_MODULE_SIGHT;
  }
}
