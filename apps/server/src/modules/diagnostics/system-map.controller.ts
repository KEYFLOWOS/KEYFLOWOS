import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard, isAdminSignIn, type AdminRequestLike } from '../../core/auth/admin.guard';
import { SystemMapService } from './system-map.service';

const MODULE_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HEX_SHA256_RE = /^[a-f0-9]{64}$/;

// AuthGuard + AdminGuard enforce D-291 (SUPER_ADMIN role AND admin sign-in kind)
// while inline assertSuperAdmin protects direct method invocations. Keep UseGuards
// directly beneath Controller so public-surface.spec.ts detects controller-level auth.
@Controller('api/system/map')
@UseGuards(AuthGuard, AdminGuard)
export class SystemMapController {
  constructor(@Inject(SystemMapService) private readonly systemMapService: SystemMapService) {}

  private assertSuperAdmin(req: Request): void {
    const r = req as unknown as AdminRequestLike;
    if (!r.user || r.user.role !== 'SUPER_ADMIN' || !isAdminSignIn(r)) {
      throw new ForbiddenException('Super admin access required');
    }
  }

  @Get('accounting')
  getAccounting(@Req() req: Request) {
    this.assertSuperAdmin(req);
    return this.systemMapService.loadAccountingSnapshot();
  }

  @Get('health')
  getHealth(@Req() req: Request) {
    this.assertSuperAdmin(req);
    return this.systemMapService.getHealthSummary();
  }

  @Get('module/:name')
  getModule(@Req() req: Request, @Param('name') name: string) {
    this.assertSuperAdmin(req);
    const trimmed = (name ?? '').trim();
    if (!MODULE_NAME_RE.test(trimmed)) {
      throw new BadRequestException('Invalid module name: must match ^[a-z0-9][a-z0-9-]{0,63}$');
    }
    return this.systemMapService.getModuleLookup(trimmed);
  }

  @Get('delta')
  getDelta(@Req() req: Request, @Query('previousMerkleRoot') previousMerkleRoot?: string) {
    this.assertSuperAdmin(req);
    const trimmed = (previousMerkleRoot ?? '').trim();
    if (!HEX_SHA256_RE.test(trimmed)) {
      throw new BadRequestException('Invalid previousMerkleRoot: expected 64 lowercase hex characters');
    }
    return this.systemMapService.compareMerkleRoot(trimmed);
  }
}
