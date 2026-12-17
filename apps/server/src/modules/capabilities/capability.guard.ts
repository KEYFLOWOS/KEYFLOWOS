import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isReusableCapabilityId } from '@keyflow/shared';
import { resolveRequestBusinessId, type TenantBearingRequest } from '../../core/auth/request-business-id';
import { BusinessCapabilityProfileService, CAPABILITY_NOT_ENABLED } from './business-capability-profile.service';

export const REQUIRE_CAPABILITY_KEY = 'require_capability';

export interface CapabilityRequirement {
  capabilityId: string;
  part?: string;
}

/**
 * ATLAS-E6 (packet spec.server.guard): marks a route as belonging to one engine
 * (or one engine part). CapabilityGuard reads it. The name is the one the E2-E5
 * packets cite; it is unrelated to CapabilitiesController (KEY contracts).
 */
export const RequireCapability = (capabilityId: string, part?: string) =>
  SetMetadata(REQUIRE_CAPABILITY_KEY, { capabilityId, ...(part ? { part } : {}) } as CapabilityRequirement);

const READ_METHODS = new Set(['GET', 'HEAD']);

/** The request flag a read-only pass sets (OQ4=A): the engine is off but the business has rows in it. */
export const CAPABILITY_READ_ONLY_FLAG = 'capabilityReadOnly';

/**
 * Runs after AuthGuard, BusinessGuard and ModuleScopeGuard. With the route's
 * engine (or part) on, it passes. With it off (OQ4=A):
 *   - a read (GET/HEAD) passes read-only while the business already has rows
 *     for that engine (or part), and sets request.capabilityReadOnly;
 *   - every other request answers 404 { code: 'CAPABILITY_NOT_ENABLED' }.
 * A route without @RequireCapability passes untouched. It never names a pack,
 * pilot or business (LC-D57b, D-388).
 */
@Injectable()
export class CapabilityGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(BusinessCapabilityProfileService) private readonly profiles: BusinessCapabilityProfileService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.getAllAndOverride<CapabilityRequirement | undefined>(REQUIRE_CAPABILITY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requirement) return true;

    const req = context.switchToHttp().getRequest<TenantBearingRequest & { method?: string } & Record<string, unknown>>();
    const businessId = resolveRequestBusinessId(req);
    const refuse = () =>
      new NotFoundException({
        code: CAPABILITY_NOT_ENABLED,
        message: 'This feature is not switched on for this business.',
        capabilityId: requirement.capabilityId,
        ...(requirement.part ? { part: requirement.part } : {}),
      });
    if (!businessId) throw refuse();

    if (await this.profiles.isCapabilityEnabled(businessId, requirement.capabilityId, requirement.part, req)) {
      return true;
    }
    const method = String(req.method ?? 'GET').toUpperCase();
    if (READ_METHODS.has(method)) {
      const rows = await this.countRowsSafe(businessId, requirement.capabilityId, requirement.part);
      if (rows > 0) {
        req[CAPABILITY_READ_ONLY_FLAG] = true;
        return true;
      }
    }
    throw refuse();
  }

  private async countRowsSafe(businessId: string, capabilityId: string, part?: string): Promise<number> {
    try {
      if (!isReusableCapabilityId(capabilityId)) return 0;
      return await this.profiles.countRows(businessId, capabilityId, part);
    } catch {
      return 0;
    }
  }
}
