import {
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard, isAdminSignIn, type AdminRequestLike } from '../../core/auth/admin.guard';
import { RuntimeIssueIntelligenceService } from './runtime-issue-intelligence.service';

// AuthGuard + AdminGuard directly below Controller enforce D-291 (SUPER_ADMIN + admin sign-in)
// and satisfy public-surface.spec.ts controller-level guard detection.
@Controller('api/system/issues')
@UseGuards(AuthGuard, AdminGuard)
export class RuntimeIssueIntelligenceController {
  constructor(
    @Inject(RuntimeIssueIntelligenceService)
    private readonly intelligenceService: RuntimeIssueIntelligenceService,
  ) {}

  private assertSuperAdmin(req: Request): void {
    const r = req as unknown as AdminRequestLike;
    if (!r.user || r.user.role !== 'SUPER_ADMIN' || !isAdminSignIn(r)) {
      throw new ForbiddenException('Super admin access required');
    }
  }

  @Get('live')
  getLiveIssues(@Req() req: Request, @Query('limit') limit?: string) {
    this.assertSuperAdmin(req);
    const parsed = Number.parseInt(limit ?? '', 10);
    const maxIssues = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 200) : 50;
    return this.intelligenceService.collectLiveSnapshot({ maxIssues });
  }

  @Get('remediation-packets')
  getRemediationPackets(@Req() req: Request, @Query('limit') limit?: string) {
    this.assertSuperAdmin(req);
    const parsed = Number.parseInt(limit ?? '', 10);
    const clamped = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 20) : 5;
    const snapshot = this.intelligenceService.collectLiveSnapshot({ maxIssues: 100 });
    return {
      schema: 'keyflowos.remediation-packets.v1',
      candidateOnly: true,
      pareto: snapshot.pareto,
      packets: this.intelligenceService.buildRemediationPackets(snapshot, clamped),
    };
  }
}
