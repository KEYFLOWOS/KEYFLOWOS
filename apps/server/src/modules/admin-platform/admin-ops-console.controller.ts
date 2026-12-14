import { Controller, Get, Header, Inject, Optional, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import {
  DeterministicRuntimeService,
  type HomeostasisSnapshot,
} from '../../core/deterministic/phase-b-runtime.service';
import { AdminOpsConsoleService, type OpsConsoleSnapshot } from './admin-ops-console.service';

/**
 * D-237 / D-291 (OPS-CONSOLE-READONLY, server half):
 * Bounded, owner-only (`SUPER_ADMIN` + local HMAC admin sign-in), strictly read-only
 * engineering console endpoint. No mutations, no approval/execution actions, and no
 * browser-exposed credentials.
 */
@Controller('api/admin/ops')
@UseGuards(AuthGuard, AdminGuard)
export class AdminOpsConsoleController {
  constructor(
    @Inject(AdminOpsConsoleService)
    private readonly opsConsole: AdminOpsConsoleService,
    @Optional()
    @Inject(DeterministicRuntimeService)
    private readonly deterministicRuntime?: DeterministicRuntimeService,
  ) {}

  @Get('console')
  @Header('Cache-Control', 'no-store')
  async getConsole(): Promise<OpsConsoleSnapshot> {
    return this.opsConsole.getSnapshot();
  }

  @Get('homeostasis')
  @Header('Cache-Control', 'no-store')
  getHomeostasis(): {
    readOnly: true;
    engine: 'E09';
    generatedAt: string;
    homeostasis: HomeostasisSnapshot;
  } {
    const snapshot = this.deterministicRuntime?.getHomeostasisSnapshot() ?? {
      breakers: [],
      activeTenantBuckets: 0,
      openBreakers: [],
      healthy: true,
    };
    return {
      readOnly: true,
      engine: 'E09',
      generatedAt: new Date().toISOString(),
      homeostasis: snapshot,
    };
  }
}
