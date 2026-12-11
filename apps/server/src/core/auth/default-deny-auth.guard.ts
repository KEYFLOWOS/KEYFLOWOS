/**
 * LC-D41 Wave 7 (EG-012 / M02): Default-Deny Global Auth Guard.
 *
 * Fail-closed authentication gate:
 *   - If handler or controller carries `@Public(reason)` with a valid non-empty
 *     justification, permits the request without a bearer token.
 *   - Otherwise delegates unconditionally to `AuthGuard.canActivate(context)`,
 *     ensuring any newly created route missing `@UseGuards(...)` fails closed
 *     instead of silently exposing an unauthenticated endpoint.
 */
import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { PUBLIC_ROUTE_METADATA_KEY, type PublicRouteMetadata } from './public.decorator';

@Injectable()
export class DefaultDenyAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthGuard) private readonly authGuard: AuthGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Non-HTTP contexts (e.g., WebSocket gateways like KeyCortexGateway) carry their
    // own dedicated connection/frame authenticators (KeyCortexWsAuthService).
    if (typeof context.getType === 'function' && context.getType() !== 'http') {
      return true;
    }

    const meta = this.reflector.getAllAndOverride<PublicRouteMetadata | undefined>(
      PUBLIC_ROUTE_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (meta?.isPublic === true && typeof meta.reason === 'string' && meta.reason.trim().length >= 8) {
      return true;
    }

    const allowed = await this.authGuard.canActivate(context);
    if (!allowed) {
      throw new UnauthorizedException('Authentication required (default-deny guard)');
    }
    return true;
  }
}
