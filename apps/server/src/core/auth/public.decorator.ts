/**
 * LC-D41 Wave 7 (EG-012 / M02): Explicit Audited `@Public(reason)` Route Allowlist Decorator.
 *
 * Replaces implicit opt-in authentication with explicit, reason-documented public
 * route opt-outs so `DefaultDenyAuthGuard` fails closed on every unannotated route.
 */
import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE_METADATA_KEY = 'keyflow:public_route_metadata';

export interface PublicRouteMetadata {
  isPublic: true;
  reason: string;
}

/**
 * Explicitly marks a controller or handler as intentionally unauthenticated.
 * Requires a non-empty audit reason explaining why public access is safe.
 */
export function Public(reason: string): MethodDecorator & ClassDecorator {
  const cleaned = typeof reason === 'string' ? reason.trim() : '';
  if (cleaned.length < 8) {
    throw new Error('@Public(reason) requires an explicit audit justification (>= 8 chars)');
  }
  return SetMetadata<string, PublicRouteMetadata>(PUBLIC_ROUTE_METADATA_KEY, {
    isPublic: true,
    reason: cleaned,
  });
}
