import { Injectable, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import {
  db,
  dbHealth,
  withStrictTenantRlsContext,
  withTenantRlsContext,
  type RlsTransactionExecutor,
} from '@keyflow/db';
import { getCurrentBusinessId } from '../tenant/tenant-context';

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  // Keep runtime wiring to the generated Prisma client while preserving its typing.
  readonly client: typeof db = db;

  async onModuleInit() {
    // Attempt to connect with exponential backoff. If the DB is briefly
    // unavailable at boot (e.g. container start-order race), retry instead
    // of crashing the entire application.
    const maxRetries = 5;
    const baseDelayMs = 500;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const { ok, latencyMs } = await dbHealth();
      if (ok) {
        this.logger.log(`Prisma connected (health-check ${latencyMs}ms)`);
        return;
      }

      if (attempt === maxRetries) {
        this.logger.error(
          `Prisma failed to connect after ${maxRetries} attempts. ` +
            `The application will continue starting but queries will fail until the database is reachable.`,
        );
        return;
      }

      const delay = baseDelayMs * 2 ** (attempt - 1);
      this.logger.warn(`DB unreachable (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  async onModuleDestroy() {
    this.logger.log('Disconnecting Prisma...');
    await this.client.$disconnect().catch((err: unknown) => {
      this.logger.warn(`Prisma disconnect error: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * Executes `fn` inside a PostgreSQL transaction with transaction-local RLS context
   * (`SET LOCAL app.current_business_id = $1`) bound via `withTenantRlsContext` (EG-011).
   */
  async withTenantRls<T, Tx extends RlsTransactionExecutor = typeof db>(
    businessId: string,
    fn: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return withTenantRlsContext<T, Tx>(
      this.client as unknown as { $transaction: <R>(cb: (tx: Tx) => Promise<R>) => Promise<R> },
      businessId,
      fn,
    );
  }

  /**
   * Audit Finding 3: Executes `fn` inside a fail-closed PostgreSQL RLS transaction
   * (`SET LOCAL app.rls_strict = 'on'` + `SET LOCAL app.current_business_id = $1`).
   */
  async withStrictTenantRls<T, Tx extends RlsTransactionExecutor = typeof db>(
    businessId: string,
    fn: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return withStrictTenantRlsContext<T, Tx>(
      this.client as unknown as { $transaction: <R>(cb: (tx: Tx) => Promise<R>) => Promise<R> },
      businessId,
      fn,
    );
  }

  /**
   * Executes `fn` under fail-closed PostgreSQL RLS using the active AsyncLocalStorage TenantContext.
   * Fails closed if no ambient tenant context is bound.
   */
  async withCurrentTenantRls<T, Tx extends RlsTransactionExecutor = typeof db>(
    fn: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    const businessId = getCurrentBusinessId();
    if (!businessId) {
      throw new Error('EG-011: withCurrentTenantRls requires an active TenantContext businessId');
    }
    return this.withStrictTenantRls<T, Tx>(businessId, fn);
  }

  /**
   * Lightweight readiness probe. Called by /readyz to ensure the DB is
   * still reachable before the orchestrator routes traffic here.
   */
  async isHealthy(): Promise<{ ok: boolean; latencyMs: number }> {
    return dbHealth();
  }
}
