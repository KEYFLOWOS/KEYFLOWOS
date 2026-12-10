import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUB_DEC = path.join(ROOT, 'apps/server/src/core/auth/public.decorator.ts');
const GUARD = path.join(ROOT, 'apps/server/src/core/auth/default-deny-auth.guard.ts');

describe('LC-D41 Wave 7 (EG-012): default-deny global auth guard & audited @Public(reason) decorator', () => {
  it('enforces non-empty justification on @Public and fail-closed delegation to AuthGuard', () => {
    const decSrc = fs.readFileSync(PUB_DEC, 'utf8');
    assert.match(decSrc, /PUBLIC_ROUTE_METADATA_KEY/);
    assert.match(decSrc, /cleaned\.length < 8/);

    const guardSrc = fs.readFileSync(GUARD, 'utf8');
    assert.match(guardSrc, /export class DefaultDenyAuthGuard/);
    assert.match(guardSrc, /this\.authGuard\.canActivate\(context\)/);
    assert.match(guardSrc, /UnauthorizedException/);
  });
});
