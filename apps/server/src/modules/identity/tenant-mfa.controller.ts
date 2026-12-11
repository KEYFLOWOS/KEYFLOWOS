import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { CurrentUser, type AuthenticatedUser } from '../../core/decorators/current-user.decorator';
import { DisableTenantMfaDto, VerifyTenantTotpDto } from './dto/tenant-mfa.dto';
import { TenantMfaService } from './tenant-mfa.service';

/**
 * LC-D41 Wave 41 (EG-017): Authenticated tenant TOTP MFA enrollment & management controller.
 * All routes are fail-closed under `AuthGuard` and operate strictly on the authenticated principal (`req.user.id`).
 */
@Controller('identity/mfa')
@UseGuards(AuthGuard)
export class TenantMfaController {
  constructor(@Inject(TenantMfaService) private readonly tenantMfa: TenantMfaService) {}

  private requestMeta(req: Request) {
    return {
      ip: req.ip || (req.socket as { remoteAddress?: string } | undefined)?.remoteAddress || 'unknown',
      userAgent: ((req.headers['user-agent'] as string | undefined) ?? '').slice(0, 512),
    };
  }

  private requireUserId(user: AuthenticatedUser | undefined): string {
    if (!user?.id) {
      throw new UnauthorizedException('Authentication required');
    }
    return user.id;
  }

  @Get('status')
  getStatus(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.tenantMfa.getStatus(this.requireUserId(user));
  }

  @Post('enroll')
  beginEnrollment(@CurrentUser() user: AuthenticatedUser | undefined, @Req() req: Request) {
    return this.tenantMfa.beginEnrollment(this.requireUserId(user), user?.email, this.requestMeta(req));
  }

  @Post('verify')
  confirmEnrollment(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() body: VerifyTenantTotpDto,
    @Req() req: Request,
  ) {
    return this.tenantMfa.confirmEnrollment(this.requireUserId(user), body.code, this.requestMeta(req));
  }

  @Post('disable')
  disable(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() body: DisableTenantMfaDto,
    @Req() req: Request,
  ) {
    return this.tenantMfa.disable(
      this.requireUserId(user),
      { totpCode: body.totpCode, recoveryCode: body.recoveryCode },
      this.requestMeta(req),
    );
  }

  @Post('recovery-codes/regenerate')
  regenerateRecoveryCodes(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() body: VerifyTenantTotpDto,
    @Req() req: Request,
  ) {
    return this.tenantMfa.regenerateRecoveryCodes(
      this.requireUserId(user),
      body.code,
      this.requestMeta(req),
    );
  }
}
