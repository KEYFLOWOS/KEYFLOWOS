import { Logger, MiddlewareConsumer, Module, NestModule, RequestMethod, type Type } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as trpcExpress from '@trpc/server/adapters/express';
import { appRouter, type AppContext } from '@keyflow/api';
import { db } from '@keyflow/db';
import { DiagnosticsService } from './modules/diagnostics/diagnostics.service';
import { DiagnosticsModule } from './modules/diagnostics/diagnostics.module';

export const TRPC_BUSINESS_HEADER = 'x-business-id';
const TRPC_BUSINESS_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const trpcLogger = new Logger('TrpcModule');

export interface TrpcBusinessRequest {
  headers?: Record<string, string | string[] | undefined>;
  user?: { id?: string; email?: string; role?: string };
  business?: { id: string; role: string };
}

export interface TrpcBusinessLookupDb {
  business: {
    findFirst: (args: {
      where: { id: string; members: { some: { userId: string } } };
      select: {
        id: true;
        members: { where: { userId: string }; select: { role: true }; take: 1 };
      };
    }) => Promise<{ id: string; members: Array<{ role: string }> } | null>;
  };
}

export function isValidTrpcBusinessId(raw: unknown): raw is string {
  return typeof raw === 'string' && TRPC_BUSINESS_ID_RE.test(raw);
}

/**
 * Resolve `req.business` for `/trpc` requests from the `x-business-id` header
 * backed strictly by a live DB `Membership` row (D-104 / D-116 / D-125).
 *
 * Fail-closed guarantees:
 * - Always clears any pre-existing `req.business` before evaluation.
 * - Unauthenticated callers or missing/malformed headers perform zero DB queries.
 * - Role is always read from `Membership.role`, never from client headers or `Business.ownerId`.
 * - Downstream `assertBusinessRole` still re-verifies DB membership & role independently.
 */
export async function resolveTrpcBusinessContext(
  req: TrpcBusinessRequest,
  dbClient: TrpcBusinessLookupDb = db as unknown as TrpcBusinessLookupDb,
): Promise<void> {
  req.business = undefined;

  const userId = req.user?.id;
  if (!userId) {
    return;
  }

  const rawHeader = req.headers?.[TRPC_BUSINESS_HEADER];
  if (!isValidTrpcBusinessId(rawHeader)) {
    return;
  }

  try {
    const business = await dbClient.business.findFirst({
      where: { id: rawHeader, members: { some: { userId } } },
      select: {
        id: true,
        members: { where: { userId }, select: { role: true }, take: 1 },
      },
    });
    const role = business?.members?.[0]?.role;
    if (business && role) {
      req.business = { id: business.id, role };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    trpcLogger.warn(`Failed to resolve tRPC business context (fail-closed): ${msg}`);
    req.business = undefined;
  }
}

export function createTrpcBusinessMiddleware(
  dbClient: TrpcBusinessLookupDb = db as unknown as TrpcBusinessLookupDb,
): (req: TrpcBusinessRequest, res: unknown, next: () => void) => void {
  return (req, _res, next) => {
    void resolveTrpcBusinessContext(req, dbClient).finally(() => next());
  };
}

@Module({ imports: [DiagnosticsModule] })
export class TrpcModule implements NestModule {
  constructor(
    private readonly events: EventEmitter2,
    private readonly diagnosticsService: DiagnosticsService,
  ) {}

  configure(consumer: MiddlewareConsumer) {
    const diagnostics = this.diagnosticsService;
    consumer
      .apply(
        createTrpcBusinessMiddleware(db as unknown as TrpcBusinessLookupDb),
        trpcExpress.createExpressMiddleware({
          router: appRouter,
          createContext: ({ req }): AppContext => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- bridging Express req augmentation to tRPC context
            const { user, business } = req as { user?: any; business?: any };
            return {
              db,
              user,
              business,
              eventBus: this.events,
              diagnostics,
            };
          },
        }),
      )
      .forRoutes({ path: '/trpc', method: RequestMethod.ALL });
  }
}

/**
 * D-68 (owner ruling, 2026-11-03): the tRPC endpoint is unmounted by default.
 *
 * AppModule spreads this into its imports instead of naming TrpcModule, so the
 * module, its providers and its /trpc middleware exist only when TRPC_ENABLED
 * is exactly '1'. Anything else (unset, empty, 'true', '0') leaves /trpc
 * answering the same 404 as an unknown route. The router has no web consumer,
 * runs outside the Nest interceptors that fill the tenant context, and carries
 * known holes (V1-26, packages/api/src/routers/crm.contact-detail.spec.ts), so
 * serving it is an explicit operator choice, never a default.
 *
 * Read when AppModule is evaluated: main.ts loads .env before it imports
 * AppModule, so a TRPC_ENABLED set there is seen.
 */
export function trpcModuleImports(flag: string | undefined = process.env.TRPC_ENABLED): Type[] {
  return flag === '1' ? [TrpcModule] : [];
}
