/**
 * There is no global auth guard. Every protected route opts in.
 *
 * `grep APP_GUARD apps/server/src` returns nothing. Authentication is applied
 * per controller or per handler with `@UseGuards(AuthGuard, BusinessGuard)` —
 * which means the default for a new route is PUBLIC, and forgetting the
 * decorator produces no error, no warning, and a working endpoint.
 *
 * That is not hypothetical here. `POST /api/v1/cortex/phone/inbound` was live
 * and unauthenticated in production: the controller carried a guard on one of
 * its two handlers, and the other relied on a Twilio signature check that
 * returned `true` when no signing key was configured — which was the case in
 * production. It was fixed to fail closed, but nothing would have reported it.
 *
 * P315 (FG-PUBLIC-SURFACE-AST, D-331 / D-334 N-6): rewritten from regex to
 * TypeScript AST (`ts.createSourceFile`). The prior regex parser had three
 * false-green holes:
 *   1. Substring regex matching on `@UseGuards(...AuthGuard...)` treated
 *      `OptionalAuthGuard` as `AuthGuard`, hiding unauthenticated `POST community/profile-views/:viewedBusinessId`
 *      and `GET identity/businesses/slug-check/:slug`.
 *   2. `@Sse` was missing from `ROUTE`, letting guarded `@Sse` handlers cancel
 *      out unguarded HTTP handlers (`GET crm/health`).
 *   3. Class-head slicing misclassified 5 class-guarded controllers (41 phantom
 *      entries: `leverage`, `feature-flags`, `key-connector`, `keystore-admin`,
 *      `keystore`), inflating `ACKNOWLEDGED_PUBLIC` from 168 to 209.
 *
 * NOT COUNTED HERE: /trpc. TrpcModule (apps/server/src/trpc.module.ts) mounts
 * @keyflow/api's router as Express middleware, not as controller handlers, so
 * this parser cannot see it, and its procedures authenticate inside tRPC
 * (protectedProcedure), outside AuthGuard. D-68 (2026-11-03): it is unmounted
 * by default; AppModule imports TrpcModule only when TRPC_ENABLED=1, and
 * otherwise every /trpc request answers the 404 an unknown route answers.
 * Pinned by src/trpc.module.spec.ts (the wiring) and
 * test/trpc-mount-flag.integration.test.ts (the built server, both ways).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';

const SRC = path.join(__dirname, '..', '..');

const HTTP_ROUTE_DECORATORS = new Set([
  'Get',
  'Post',
  'Put',
  'Patch',
  'Delete',
  'Head',
  'Options',
  'All',
  'Sse',
  'RequestMapping',
  'Search',
  'Propfind',
  'Proppatch',
  'Mkcol',
  'Copy',
  'Move',
  'Lock',
  'Unlock',
]);

function isAuthGuardModule(modSpec: string): boolean {
  return /(?:^|\/)auth\.guard(?:\.ts)?$/.test(modSpec) || /(?:^|\/)auth(?:\/index(?:\.ts)?)?$/.test(modSpec);
}

function controllers(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (['node_modules', 'dist'].includes(e.name)) continue;
        walk(p);
      } else if (/\.controller\.ts$/.test(e.name)) out.push(p);
    }
  };
  walk(SRC);
  return out.sort();
}

interface Surface {
  handlers: number;
  open: number;
}

function getDecorators(node: ts.Node): readonly ts.Decorator[] {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
}

function unwrapParens(expr: ts.Expression): ts.Expression {
  let cur = expr;
  while (ts.isParenthesizedExpression(cur)) cur = cur.expression;
  return cur;
}

function decoratorTarget(dec: ts.Decorator): { ns: string | null; name: string } | null {
  const expr = unwrapParens(dec.expression);
  const target = ts.isCallExpression(expr) ? unwrapParens(expr.expression) : expr;
  if (ts.isIdentifier(target)) return { ns: null, name: target.text };
  if (ts.isPropertyAccessExpression(target)) {
    const base = unwrapParens(target.expression);
    if (ts.isIdentifier(base)) return { ns: base.text, name: target.name.text };
    return { ns: '', name: target.name.text };
  }
  return null;
}

function isExactAuthGuardExpr(
  expr: ts.Expression,
  authGuardAliases: Set<string>,
  authNamespaces: Set<string>,
): boolean {
  const unwrapped = unwrapParens(expr);
  if (ts.isIdentifier(unwrapped)) {
    return authGuardAliases.has(unwrapped.text);
  }
  if (ts.isPropertyAccessExpression(unwrapped)) {
    const base = unwrapParens(unwrapped.expression);
    return (
      ts.isIdentifier(base) &&
      authNamespaces.has(base.text) &&
      unwrapped.name.text === 'AuthGuard'
    );
  }
  return false;
}

function hasAuthGuard(
  decorators: readonly ts.Decorator[],
  authGuardAliases: Set<string>,
  authNamespaces: Set<string>,
  useGuardsAliases: Set<string>,
  nestCommonNamespaces: Set<string>,
): boolean {
  for (const dec of decorators) {
    const target = decoratorTarget(dec);
    if (!target) continue;
    const isNestUseGuards =
      target.ns === null
        ? useGuardsAliases.has(target.name)
        : nestCommonNamespaces.has(target.ns) && target.name === 'UseGuards';
    if (!isNestUseGuards) continue;
    const expr = unwrapParens(dec.expression);
    if (!ts.isCallExpression(expr)) continue;
    for (const arg of expr.arguments) {
      if (isExactAuthGuardExpr(arg, authGuardAliases, authNamespaces)) {
        return true;
      }
    }
  }
  return false;
}

function surfaceOf(src: string): Surface {
  const sf = ts.createSourceFile(
    'controller.ts',
    src,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

  // Track AuthGuard ONLY from real auth-guard module imports (never pre-seeded,
  // never shadowed by OptionalAuthGuard or local classes/foreign modules), and
  // track UseGuards ONLY from `@nestjs/common` imports (never arbitrary objects).
  const authGuardAliases = new Set<string>();
  const authNamespaces = new Set<string>();
  const useGuardsAliases = new Set<string>();
  const nestCommonNamespaces = new Set<string>();
  const routeAliases = new Set<string>(HTTP_ROUTE_DECORATORS);
  const controllerAliases = new Set<string>(['Controller']);

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.importClause) continue;
    const modSpec = ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : '';
    const bindings = stmt.importClause.namedBindings;
    if (!bindings) continue;
    if (ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        const orig = el.propertyName ? el.propertyName.text : el.name.text;
        if (orig === 'AuthGuard' && isAuthGuardModule(modSpec)) {
          authGuardAliases.add(el.name.text);
        }
        if (orig === 'UseGuards' && modSpec === '@nestjs/common') {
          useGuardsAliases.add(el.name.text);
        }
        if (HTTP_ROUTE_DECORATORS.has(orig)) routeAliases.add(el.name.text);
        if (orig === 'Controller') controllerAliases.add(el.name.text);
      }
    } else if (ts.isNamespaceImport(bindings)) {
      if (isAuthGuardModule(modSpec)) {
        authNamespaces.add(bindings.name.text);
      }
      if (modSpec === '@nestjs/common') {
        nestCommonNamespaces.add(bindings.name.text);
      }
    }
  }

  let handlers = 0;
  let open = 0;

  const visit = (node: ts.Node) => {
    if (ts.isClassDeclaration(node)) {
      const classDecs = getDecorators(node);
      const isController = classDecs.some((d) => {
        const target = decoratorTarget(d);
        if (!target) return false;
        return target.ns === null
          ? controllerAliases.has(target.name)
          : target.name === 'Controller';
      });
      if (isController) {
        const classGuarded = hasAuthGuard(
          classDecs,
          authGuardAliases,
          authNamespaces,
          useGuardsAliases,
          nestCommonNamespaces,
        );

        for (const member of node.members) {
          if (!ts.isMethodDeclaration(member)) continue;
          const memberDecs = getDecorators(member);
          const routeDecs = memberDecs.filter((d) => {
            const target = decoratorTarget(d);
            if (!target) return false;
            return target.ns === null
              ? routeAliases.has(target.name)
              : HTTP_ROUTE_DECORATORS.has(target.name);
          });
          if (routeDecs.length === 0) continue;

          handlers += routeDecs.length;
          if (
            !classGuarded &&
            !hasAuthGuard(
              memberDecs,
              authGuardAliases,
              authNamespaces,
              useGuardsAliases,
              nestCommonNamespaces,
            )
          ) {
            open += routeDecs.length;
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return { handlers, open };
}

function measure(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of controllers()) {
    const { open } = surfaceOf(fs.readFileSync(f, 'utf8'));
    if (open > 0) out[path.relative(SRC, f).split(path.sep).join('/')] = open;
  }
  return out;
}

/**
 * Handlers reachable without AuthGuard, by controller. Shrink-only.
 *
 * An entry is NOT an approval. It records that the route is public today and
 * that something else — a signature, a token, an inline assertion — is expected
 * to be standing in. Adding one means saying which.
 */
const ACKNOWLEDGED_PUBLIC: Record<string, number> = {
  'app.controller.ts': 4,
  'core/connectors/form-webhook.controller.ts': 1,
  'core/connectors/google-suite.controller.ts': 1,
  'modules/admin-auth/admin-auth.controller.ts': 3,
  'modules/ai/ai.controller.ts': 1,
  'modules/ai/code-executor.controller.ts': 1,
  'modules/automation/automation.controller.ts': 1,
  // 5th is publicAvailableSlots: the free-slot list the booking widget needs.
  // Public because a customer choosing a time has no session. Read-only,
  // rate limited at 60/min, and it returns timestamps and nothing else — no
  // contact, no booking, nothing about who holds the slots it leaves out.
  'modules/bookings/bookings.controller.ts': 5,
  'modules/calendar/calendar.controller.ts': 1,
  'modules/catalog/catalog.controller.ts': 1,
  'modules/chatwoot/chatwoot.controller.ts': 1,
  // 11 -> 10: POST businesses/:businessId/invoices now carries the same
  // guards as every other write on this controller. It was the primary
  // invoice-creation route with no auth, no tenant check and no plan limit,
  // which also made it a way around RequirePlanLimit('invoices').
  // 10 -> 11 (V1-49-PUBLIC-RECEIPT, M24, D-07): GET
  // public/invoice-link/:token/receipt, the customer's receipt. Necessarily
  // unauthenticated (the customer has no session). What stands in: the
  // pay-link token IS the credential (24 crypto-random bytes, V1-48; unknown,
  // expired, inactive and foreign-tenant links answer one 404) plus
  // @PublicRateLimit(30, 60_000). Read-only; a projection with no payment
  // rows, references or customer email.
  'modules/commerce/commerce.controller.ts': 11,
  'modules/communications/communications.controller.ts': 3,
  'modules/communications/inbound-communications.controller.ts': 2,
  'modules/connect/microsoft-oauth.controller.ts': 1,
  'modules/crm/crm-google.controller.ts': 1,
  'modules/crm/privacy/contact-privacy.controller.ts': 1,
  'modules/documents/documents.controller.ts': 3,
  'modules/education/education.controller.ts': 2,
  'modules/email-marketing/email-marketing.controller.ts': 3,
  'modules/flow-signal/flow-signal-role.controller.ts': 1,
  'modules/flow/flow.controller.ts': 1,
  'modules/gamification/gamification.controller.ts': 1,
  'modules/google-drive/google-drive.controller.ts': 1,
  // 9 -> 11: forgot-password and reset-password. Both are necessarily
  // unauthenticated — the whole premise is a user who cannot sign in — so what
  // stands in for a guard is stated here rather than assumed:
  //   forgot-password  rate limited per IP and per email, returns an identical
  //                    body for known and unknown addresses so it cannot be
  //                    used to enumerate accounts, and refuses any redirect
  //                    target outside the configured origins.
  //   reset-password   the recovery token IS the credential. It is verified
  //                    before anything else happens, the new password goes
  //                    through the same PasswordPolicyService signup uses
  //                    (including the Pwned Passwords lookup), and every other
  //                    session is dropped on success.
  //   refresh          the refresh token IS the credential — the access token
  //                    that would normally authenticate this call has expired,
  //                    which is the entire reason the caller is here. Rate
  //                    limited per IP, and every FAILED exchange is audited
  //                    (successes are once-an-hour routine and would bury the
  //                    ledger; a failure is what a replayed token looks like).
  //   magic-link       PR #1074: POST /identity/magic-link, server-proxied
  //                    passwordless sign-in link. Necessarily unauthenticated
  //                    (the user is signing in). Rate limited per IP and per
  //                    email, validates redirectTo against allowedCorsOrigins(),
  //                    and returns an identical body for known and unknown
  //                    addresses so it cannot enumerate accounts. Offset by
  //                    hardening unused GET /identity/completeness-tiers to
  //                    authenticated-only so the unauthenticated surface stays
  //                    monotonic at 12 (total 117).
  'modules/identity/identity.controller.ts': 12,
  'modules/lead-forms/lead-forms.controller.ts': 1,
  'modules/livekit/livekit.controller.ts': 1,
  'modules/marketplace/marketplace-public.controller.ts': 1,
  'modules/payments/payments.controller.ts': 11,
  'modules/phone-voice/phone-voice.controller.ts': 1,
  'modules/portal/portal.controller.ts': 1,
  'modules/public-events/presence.controller.ts': 1,
  'modules/public-events/public-events.controller.ts': 1,
  'modules/risc/risc.controller.ts': 1,
  'modules/site/presence/presence.controller.ts': 3,
  // 16 -> 17: GET storefront/public/:slug/gateways (G6PUB-R3-STORE-ORDER-DOORS). The storefront's
  // gateway ids, names and currencies only (the invoice pay page's public list, PaymentsService.
  // getAvailableGateways), for a store that is on (getPublicStorefront 404s otherwise); rate limited.
  'modules/site/site.controller.ts': 17,
  'modules/social/social.controller.ts': 5,
  'modules/subscriptions/subscriptions.controller.ts': 2,
  'modules/templates/templates.controller.ts': 2,
  'modules/webhooks/webhooks.controller.ts': 2,
  'modules/whatsapp/whatsapp.controller.ts': 4,
};

describe('the unauthenticated HTTP surface', () => {
  it('the parser handles a class-level guard — key-cortex is fully covered', () => {
    // 52 live handlers (75 before P446 / D-342 retired 23 dead routes), one @UseGuards
    // directly under @Controller. If this reads as open, the class-level guard detection
    // is wrong and every number below is inflated.
    const src = fs.readFileSync(
      path.join(SRC, 'modules', 'key-cortex', 'key-cortex.controller.ts'),
      'utf8',
    );
    const s = surfaceOf(src);
    expect(s.handlers).toBe(52);
    expect(s.open, 'a class-level guard was not detected').toBe(0);

    // Negative controls (P315): comments, strings, and OptionalAuthGuard never satisfy AuthGuard.
    expect(
      surfaceOf(`
        import { Controller, Get, Post, Sse, UseGuards } from '@nestjs/common';
        import { OptionalAuthGuard } from '../../core/auth/optional-auth.guard';
        @Controller('x')
        export class XController {
          // @UseGuards(AuthGuard)
          @UseGuards(OptionalAuthGuard)
          @Post('a') a() {}
          @Get('b') b() { const fake = "@UseGuards(AuthGuard)"; return fake; }
          @Sse('stream') stream() {}
        }
      `),
    ).toEqual({ handlers: 3, open: 3 });

    // Guarded @Sse never cancels out an unguarded @Get on the same controller.
    expect(
      surfaceOf(`
        import { Controller, Get, Sse, UseGuards } from '@nestjs/common';
        import { AuthGuard } from '../../core/auth/auth.guard';
        @Controller('c')
        export class CController {
          @Get('health') health() {}
          @UseGuards(AuthGuard, BusinessGuard)
          @Sse('events') events() {}
        }
      `),
    ).toEqual({ handlers: 2, open: 1 });

    // P315-REV-2 negative controls: shadowed/foreign AuthGuard, @RequestMapping/@Search,
    // fake Obj.UseGuards, and nested namespace controllers must all fail closed (count as open).
    expect(
      surfaceOf(`
        import { Controller, Get, UseGuards } from '@nestjs/common';
        import { OptionalAuthGuard as AuthGuard } from '../../core/auth/optional-auth.guard';
        @Controller('x') export class XController { @UseGuards(AuthGuard) @Get('leak') leak() {} }
      `),
    ).toEqual({ handlers: 1, open: 1 });
    expect(
      surfaceOf(`
        import { Controller, Get, UseGuards } from '@nestjs/common';
        import { AuthGuard } from './fake-noop-guard';
        @Controller('x') export class XController { @UseGuards(AuthGuard) @Get('leak') leak() {} }
      `),
    ).toEqual({ handlers: 1, open: 1 });
    expect(
      surfaceOf(`
        import { Controller, RequestMapping, Search } from '@nestjs/common';
        @Controller('x') export class XController {
          @RequestMapping({ path: 'a' }) a() {}
          @Search('b') b() {}
        }
      `),
    ).toEqual({ handlers: 2, open: 2 });
    expect(
      surfaceOf(`
        import { Controller, Get } from '@nestjs/common';
        import { AuthGuard } from '../../core/auth/auth.guard';
        const FakeObj = { UseGuards: (..._g: unknown[]) => () => {} };
        @Controller('x') export class XController { @FakeObj.UseGuards(AuthGuard) @Get('leak') leak() {} }
      `),
    ).toEqual({ handlers: 1, open: 1 });
    expect(
      surfaceOf(`
        import { Controller, Get } from '@nestjs/common';
        namespace Inner { @Controller('x') export class XController { @Get('leak') leak() {} } }
      `),
    ).toEqual({ handlers: 1, open: 1 });
  });

  it('the parser handles a per-handler guard — phone-voice has exactly one open route', () => {
    // The case a file-level check gets wrong, and the one that was actually
    // exploitable. If this stops reading 1, the gate has gone blind to the
    // defect it exists for.
    const src = fs.readFileSync(
      path.join(SRC, 'modules', 'phone-voice', 'phone-voice.controller.ts'),
      'utf8',
    );
    expect(surfaceOf(src)).toEqual({ handlers: 2, open: 1 });
  });

  it('finds the whole surface — this is not vacuous', () => {
    const total = controllers().reduce(
      (n, f) => n + surfaceOf(fs.readFileSync(f, 'utf8')).handlers,
      0,
    );
    expect(total, 'route handlers not being counted').toBeGreaterThan(2000);
  });

  it('no controller exposes an unauthenticated handler that is not acknowledged', () => {
    const measured = measure();

    const added = Object.entries(measured)
      .filter(([f, n]) => !(f in ACKNOWLEDGED_PUBLIC) || n > ACKNOWLEDGED_PUBLIC[f])
      .map(([f, n]) => `${f}: ${n} open (acknowledged ${ACKNOWLEDGED_PUBLIC[f] ?? 0})`);

    expect(
      added,
      'a route is reachable without AuthGuard. There is no global guard, so a ' +
        'handler without @UseGuards(AuthGuard, ...) is public to the internet. ' +
        'If that is deliberate, say what authenticates it instead — a signature, ' +
        'a one-time token, an inline role assertion — and record it here.',
    ).toEqual([]);
  });

  it('the ledger shrinks and does not go stale', () => {
    const measured = measure();
    const overstated = Object.entries(ACKNOWLEDGED_PUBLIC)
      .filter(([f, n]) => (measured[f] ?? 0) < n)
      .map(([f, n]) => `${f}: acknowledged ${n}, now ${measured[f] ?? 0}`);

    expect(
      overstated,
      'these are guarded now — lower the number or remove the entry, so the ' +
        'list keeps meaning what it says',
    ).toEqual([]);
  });
});
