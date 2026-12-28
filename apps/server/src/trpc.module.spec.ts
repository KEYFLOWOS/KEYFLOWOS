/**
 * The tRPC surface, which is currently unreachable and was one routing fix away
 * from disclosing OAuth tokens.
 *
 * WHAT WAS FOUND. `social.listConnections` took a `businessId` straight from the
 * client and ran `ctx.db.socialConnection.findMany({ where: { businessId } })`
 * with no access check. `protectedProcedure` establishes only that the caller is
 * somebody. Three things that would normally stop this do not apply here:
 *
 *   - the router is mounted as Express middleware, so the APP_INTERCEPTOR that
 *     fills the tenant AsyncLocalStorage never runs — Nest interceptors need a
 *     controller, and /trpc has none;
 *   - SocialConnection is not in BUSINESS_ID_MODELS, so the Prisma extension
 *     would not have scoped it even if the ALS were populated;
 *   - token-encryption.ts *decrypts* socialConnection on findMany, so the rows
 *     come back with live access and refresh tokens in plaintext.
 *
 * Any authenticated user naming any businessId would have received that
 * business's Facebook, Instagram, LinkedIn and Twitter tokens.
 *
 * WHY IT WAS NOT EXPLOITABLE. The middleware is mounted with
 * `.forRoutes({ path: '/trpc', method: RequestMethod.ALL })`, which matches that
 * path EXACTLY and not below it. Measured against production:
 *
 *   GET /trpc                         -> tRPC's own error, `No "query"-procedure
 *                                        on path "trpc"` — the handler is there
 *   GET /trpc/social.listConnections  -> Nest 404, never reaches tRPC
 *
 * So all 82 procedures are dead, and the vulnerability was latent: it would have
 * gone live the moment somebody corrected the mount path to a wildcard, as a
 * routing fix, with no reason to think they were touching security. That is the
 * dangerous shape — an access-control hole parked behind an unrelated bug.
 *
 * This spec is what makes fixing the mount safe. It does not assert the router
 * stays unmounted; mounting it is a legitimate product decision. It asserts that
 * whenever that happens, every procedure taking a businessId has already checked
 * the caller is entitled to it.
 *
 * D-68 (owner ruling, 2026-11-03): the endpoint is unmounted by default.
 * AppModule takes TrpcModule only through trpcModuleImports(), which answers
 * [TrpcModule] when TRPC_ENABLED=1 and nothing otherwise, so a default server
 * has no /trpc handler and no TrpcModule providers. The last describe below
 * pins that wiring; test/trpc-mount-flag.integration.test.ts boots the built
 * server both ways and measures it over HTTP.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(__dirname, '..', '..', '..');
const ROUTERS = path.join(ROOT, 'packages', 'api', 'src', 'routers');
const SERVER_SRC = path.join(ROOT, 'apps', 'server', 'src');

interface Procedure {
  file: string;
  name: string;
  kind: string;
  body: string;
}

/**
 * Slice each procedure from its declaration to the start of the next one.
 *
 * The first version of this brace-matched forward from the first `(` after the
 * name — which is `.input(`, so every "body" was just the zod schema. It
 * reported zero procedures touching the database AND zero access checks, and the
 * second number is the one that makes it look like good news. Both were the
 * extractor. Hence the sanity assertions below.
 */
function procedures(): Procedure[] {
  const out: Procedure[] = [];
  for (const file of fs.readdirSync(ROUTERS).filter((f) => f.endsWith('.ts'))) {
    const src = fs.readFileSync(path.join(ROUTERS, file), 'utf8');
    const re = /^\s{2,}(\w+):\s*(publicProcedure|protectedProcedure|superAdminProcedure)\b/gm;
    const marks = [...src.matchAll(re)].map((m) => ({
      name: m[1],
      kind: m[2],
      index: m.index!,
    }));
    marks.forEach((m, i) => {
      out.push({
        file,
        name: m.name,
        kind: m.kind,
        body: src.slice(m.index, i + 1 < marks.length ? marks[i + 1].index : src.length),
      });
    });
  }
  return out;
}

const touchesDb = (p: Procedure) => /ctx\.db\./.test(p.body);
const namesBusinessId = (p: Procedure) => /businessId/.test(p.body);
const checksAccess = (p: Procedure) => /assertBusinessAccess|assertBusinessRole/.test(p.body);

/**
 * Procedures that read a businessId from input without an access check.
 * Shrink-only. An entry is a known hole, not an approved one.
 */
const ACKNOWLEDGED_UNCHECKED: Record<string, string> = {};

/**
 * Procedures that call `assertBusinessRole`, which reads `ctx.business`.
 * Shrink-only — now at 0 because TrpcModule wires fail-closed Membership-backed
 * `req.business` resolution from `x-business-id` before the tRPC handler.
 */
const BROKEN_BY_MISSING_CTX_BUSINESS: string[] = [];

describe('the tRPC routers cannot be mounted into a tenant leak', () => {
  const procs = procedures();

  it('the extractor sees whole procedure bodies — not just their input schemas', () => {
    expect(procs.length, 'no procedures parsed').toBeGreaterThan(70);
    expect(
      procs.filter(touchesDb).length,
      'no procedure appears to touch ctx.db — the bodies are being truncated',
    ).toBeGreaterThan(40);
    expect(
      procs.filter(checksAccess).length,
      'no procedure appears to check access — the bodies are being truncated',
    ).toBeGreaterThan(40);
  });

  it('every procedure taking a businessId verifies the caller may use it', () => {
    const unchecked = procs
      .filter((p) => touchesDb(p) && namesBusinessId(p) && !checksAccess(p))
      .filter((p) => !(`${p.file}:${p.name}` in ACKNOWLEDGED_UNCHECKED))
      .map((p) => `${p.file}:${p.name} (${p.kind})`);

    expect(
      unchecked,
      'these read a client-supplied businessId and query the database without ' +
        'establishing the caller is entitled to that business. The tenant ' +
        'extension does NOT cover /trpc — it is middleware, so no interceptor ' +
        'populates the tenant context. Call assertBusinessAccess(ctx, businessId).',
    ).toEqual([]);
  });

  it('no unauthenticated procedure reads the database', () => {
    const open = procs
      .filter((p) => p.kind === 'publicProcedure' && touchesDb(p))
      .map((p) => `${p.file}:${p.name}`);
    expect(open, 'publicProcedure has no auth at all; these query the database').toEqual([]);
  });

  it('assertBusinessRole is only used if something actually populates ctx.business', () => {
    // ctx.business comes from `req.business` in trpc.module.ts's createContext.
    // Nothing in the server sets it, so assertBusinessRole — which reads
    // ctx.business?.id and throws Forbidden when absent — can never succeed.
    // Ten key-connector procedures depend on it and would fail closed for every
    // caller. Fails safe, but the feature does not work, and the reason is two
    // packages away from where it is felt.
    const users = procs
      .filter((p) => /assertBusinessRole/.test(p.body))
      .map((p) => `${p.file}:${p.name}`);

    const populated = walk(SERVER_SRC).some((f) =>
      /(?:req|request)(?:\s+as\s+any)?\s*(?:\)|)\s*\.business\s*=|\['business'\]\s*=/.test(
        fs.readFileSync(f, 'utf8'),
      ),
    );

    if (populated) {
      // Someone wired req.business. These procedures now work, so the ledger is
      // a lie and has to go — otherwise it quietly outlives the problem.
      expect(
        BROKEN_BY_MISSING_CTX_BUSINESS,
        'req.business is now populated, so these procedures work. Empty ' +
          'BROKEN_BY_MISSING_CTX_BUSINESS.',
      ).toEqual([]);
      return;
    }

    const surprises = users.filter((u) => !BROKEN_BY_MISSING_CTX_BUSINESS.includes(u));
    expect(
      surprises,
      'these call assertBusinessRole, which reads ctx.business. Nothing in ' +
        'apps/server assigns req.business, so they throw Forbidden for every ' +
        'caller. Either populate req.business in middleware that runs before ' +
        'the tRPC handler, or take an explicit businessId and use ' +
        'assertBusinessAccess.',
    ).toEqual([]);

    const fixed = BROKEN_BY_MISSING_CTX_BUSINESS.filter((u) => !users.includes(u));
    expect(fixed, 'these are listed as broken but no longer call assertBusinessRole — remove them').toEqual(
      [],
    );
  });
});

describe('D-68: /trpc is mounted only when TRPC_ENABLED=1', () => {
  it('[D-68 RED-BEFORE] trpcModuleImports answers [TrpcModule] for exactly "1" and nothing for any other value', async () => {
    const mod = await import('./trpc.module');
    expect(typeof mod.trpcModuleImports, 'trpc.module.ts exports no trpcModuleImports()').toBe('function');
    expect(mod.trpcModuleImports('1')).toEqual([mod.TrpcModule]);
    for (const value of [undefined, '', '0', 'true', 'TRUE', 'yes', 'on', ' 1', '1 ', '01', '2']) {
      expect(mod.trpcModuleImports(value), `TRPC_ENABLED=${JSON.stringify(value)} mounted /trpc`).toEqual([]);
    }
    // trpc.module.ts pulls in @keyflow/api and the diagnostics module graph;
    // the first import takes seconds, not the 5s default's milliseconds.
  }, 120_000);

  it('[D-68 RED-BEFORE] AppModule reaches TrpcModule only through trpcModuleImports(), and nothing else imports it', () => {
    const appModule = fs.readFileSync(path.join(SERVER_SRC, 'app.module.ts'), 'utf8');
    expect(appModule, 'AppModule does not spread trpcModuleImports() into its imports').toMatch(
      /imports:\s*\[[\s\S]*\.\.\.trpcModuleImports\(\)\s*,[\s\S]*\]/,
    );

    // Any other reference would put TrpcModule (its middleware and providers)
    // back into the default application, flag or no flag.
    const elsewhere = walk(SERVER_SRC)
      .filter((f) => path.basename(f) !== 'trpc.module.ts')
      .filter((f) => /\bTrpcModule\b/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(SERVER_SRC, f));
    expect(elsewhere, 'these name TrpcModule directly instead of going through trpcModuleImports()').toEqual([]);
  });
});

describe('tRPC ctx.business middleware — fail-closed Membership resolution (trpc.broken_ctx_business 10 -> 0)', () => {
  it('clears any pre-existing req.business and skips DB queries for unauthenticated callers', async () => {
    const { resolveTrpcBusinessContext } = await import('./trpc.module');
    const findFirst = vi.fn();
    const req = {
      headers: { 'x-business-id': 'biz_123' },
      business: { id: 'spoofed_biz', role: 'OWNER' },
    };

    await resolveTrpcBusinessContext(req, { business: { findFirst } });

    expect(req.business).toBeUndefined();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('rejects missing, array, or malformed x-business-id headers without touching DB', async () => {
    const { resolveTrpcBusinessContext } = await import('./trpc.module');
    const findFirst = vi.fn();

    for (const badHeader of [undefined, '', '  ', 'biz/../../etc', 'biz;DROP TABLE', ['biz_1', 'biz_2'], 'a'.repeat(129)]) {
      const req = {
        user: { id: 'user_1' },
        headers: { 'x-business-id': badHeader },
        business: { id: 'stale', role: 'OWNER' },
      };
      await resolveTrpcBusinessContext(req, { business: { findFirst } });
      expect(req.business).toBeUndefined();
    }
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('leaves req.business undefined when the authenticated caller holds no Membership row', async () => {
    const { resolveTrpcBusinessContext } = await import('./trpc.module');
    const findFirst = vi.fn(async () => null);
    const req: { user: { id: string }; headers: Record<string, string>; business?: { id: string; role: string } } = {
      user: { id: 'outsider_1' },
      headers: { 'x-business-id': 'biz_target', 'x-business-role': 'OWNER' },
    };

    await resolveTrpcBusinessContext(req, { business: { findFirst } });

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'biz_target', members: { some: { userId: 'outsider_1' } } },
      select: {
        id: true,
        members: { where: { userId: 'outsider_1' }, select: { role: true }, take: 1 },
      },
    });
    expect(req.business).toBeUndefined();
  });

  it('populates req.business strictly from Membership.role and fails closed on DB error', async () => {
    const { resolveTrpcBusinessContext, createTrpcBusinessMiddleware } = await import('./trpc.module');

    const okDb = {
      business: {
        findFirst: vi.fn(async () => ({ id: 'biz_42', members: [{ role: 'ADMIN' }] })),
      },
    };
    const reqOk: { user: { id: string }; headers: Record<string, string>; business?: { id: string; role: string } } = {
      user: { id: 'user_admin' },
      headers: { 'x-business-id': 'biz_42', 'x-business-role': 'OWNER' },
    };
    await resolveTrpcBusinessContext(reqOk, okDb);
    expect(reqOk.business).toEqual({ id: 'biz_42', role: 'ADMIN' });

    const errDb = {
      business: {
        findFirst: vi.fn(async () => {
          throw new Error('db connection dropped');
        }),
      },
    };
    const reqErr: { user: { id: string }; headers: Record<string, string>; business?: { id: string; role: string } } = {
      user: { id: 'user_admin' },
      headers: { 'x-business-id': 'biz_42' },
      business: { id: 'spoofed', role: 'OWNER' },
    };
    await new Promise<void>((resolve) => {
      createTrpcBusinessMiddleware(errDb)(reqErr, {}, resolve);
    });
    expect(reqErr.business).toBeUndefined();
  });
});

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', 'dist'].includes(e.name)) continue;
      walk(p, out);
    } else if (e.name.endsWith('.ts') && !/\.spec\.ts$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}
