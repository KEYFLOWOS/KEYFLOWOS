import {
  Controller,
  Post,
  Get,
  Body,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Optional,
  Req,
  Res,
  UnauthorizedException,
  Inject,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AdminAuthService } from './admin-auth.service';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../core/decorators/current-user.decorator';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { AccountLockoutService } from '../../core/auth/account-lockout.service';
import { verifyTotpCode } from '../../core/auth/totp-mfa.util';
import { clearSessionCookies, setSessionCookies } from '../../core/auth/session-cookie.util';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';
import { Public } from '../../core/auth/public.decorator';

/**
 * Admin login credentials.
 *
 * The decorators are load-bearing, not cosmetic. The global ValidationPipe runs
 * with `whitelist: true`, which DELETES every property that carries no
 * class-validator metadata. Undecorated, this DTO arrived as `{}` and
 * validateCredentials(undefined, undefined) was called on every request — so
 * admin login could never succeed.
 *
 * @IsEmail rather than @IsString on email: the field is looked up against the
 * admin table, and rejecting malformed input here keeps it out of that query.
 */
export class AdminLoginDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'totpCode must be a 6-digit code' })
  totpCode?: string;
}

@Controller('api/admin/auth')
export class AdminAuthController {
  private readonly lastAcceptedTotpStep = new Map<string, number>();

  constructor(
    @Inject(AdminAuthService) private readonly adminAuth: AdminAuthService,
    @Optional()
    @Inject(AccountLockoutService)
    private readonly accountLockout?: AccountLockoutService,
  ) {}

  @Public('Admin sign-in bootstrap endpoint (rate-limited)')
  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit(5, 60_000)
  async login(
    @Body() body: AdminLoginDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const accountKey = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    // LC-D41 Wave 36 (EG-017): Enforce progressive per-account lockout before
    // running password scrypt so brute-force attempts against one account cannot
    // exhaust CPU or lock out unrelated accounts sharing an IP/NAT bucket.
    if (accountKey && this.accountLockout) {
      const lockStatus = this.accountLockout.checkStatus(accountKey);
      if (lockStatus.locked) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'ACCOUNT_LOCKED',
            message: 'Account is temporarily locked due to repeated failed login attempts.',
            retryAfterSeconds: lockStatus.retryAfterSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const user = await this.adminAuth.validateCredentials(body.email, body.password);
    if (!user) {
      if (accountKey) this.accountLockout?.recordFailure(accountKey);
      throw new UnauthorizedException('Invalid credentials');
    }

    // LC-D41 Wave 36 (EG-017): When ADMIN_TOTP_SECRET is configured, require a
    // valid RFC 6238 TOTP code with monotonic anti-replay protection.
    const adminTotpSecret = process.env.ADMIN_TOTP_SECRET?.trim();
    if (adminTotpSecret) {
      const lastAcceptedStep = accountKey ? (this.lastAcceptedTotpStep.get(accountKey) ?? null) : null;
      const totpResult = verifyTotpCode(adminTotpSecret, body.totpCode ?? '', {
        lastAcceptedStep,
      });
      if (!totpResult.valid || totpResult.acceptedStep === null) {
        if (accountKey) this.accountLockout?.recordFailure(accountKey);
        throw new UnauthorizedException('Invalid or missing MFA code');
      }
      if (accountKey) {
        if (this.lastAcceptedTotpStep.size >= 1000 && !this.lastAcceptedTotpStep.has(accountKey)) {
          const oldest = this.lastAcceptedTotpStep.keys().next().value;
          if (oldest !== undefined) this.lastAcceptedTotpStep.delete(oldest);
        }
        this.lastAcceptedTotpStep.set(accountKey, totpResult.acceptedStep);
      }
    }

    if (accountKey) this.accountLockout?.recordSuccess(accountKey);

    const token = this.adminAuth.generateToken(user);
    setSessionCookies(res, req, { adminToken: token });

    return {
      accessToken: token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }

  @Public('Admin session logout endpoint')
  @Post('logout')
  async logout(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (user.authKind !== 'admin') {
      throw new ForbiddenException('Admin sign-in required');
    }
    // Revoke the current token via jti if available; otherwise fall back to user-wide revocation
    await this.adminAuth.revokeAllTokens(user.id);
    clearSessionCookies(res, req, ['admin']);
    return { success: true };
  }

  @Public('Admin session introspection endpoint')
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser | undefined) {
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    // D-291: only a local HMAC admin token may query /api/admin/auth/me.
    // Does not require role === 'SUPER_ADMIN' so a demoted admin token still
    // observes its updated DB role (Release 0 identity-boundary contract).
    if (user.authKind !== 'admin') {
      throw new ForbiddenException('Admin sign-in required');
    }
    return {
      id: user.id,
      email: user.email,
      role: user.role,
    };
  }
}
