import { Global, Module } from '@nestjs/common';
import { SupabaseAuthService } from './supabase-auth.service';
import { SupabaseAdminService } from './supabase-admin.service';
import { AuthGuard } from './auth.guard';
import { AdminGuard } from './admin.guard';
import { BusinessGuard } from './business.guard';
import { OptionalAuthGuard } from './optional-auth.guard';
import { ModuleScopeGuard } from './module-scope.guard';
import { DefaultDenyAuthGuard } from './default-deny-auth.guard';
import {
  ACCOUNT_LOCKOUT_POLICY,
  AccountLockoutService,
  DEFAULT_LOCKOUT_POLICY,
} from './account-lockout.service';
import { WorkerDeviceSessionService } from './worker-device-session.service';

@Global()
@Module({
  providers: [
    SupabaseAuthService,
    SupabaseAdminService,
    AuthGuard,
    AdminGuard,
    BusinessGuard,
    OptionalAuthGuard,
    ModuleScopeGuard,
    DefaultDenyAuthGuard,
    { provide: ACCOUNT_LOCKOUT_POLICY, useValue: DEFAULT_LOCKOUT_POLICY },
    AccountLockoutService,
    WorkerDeviceSessionService,
  ],
  exports: [
    SupabaseAuthService,
    SupabaseAdminService,
    AuthGuard,
    AdminGuard,
    BusinessGuard,
    OptionalAuthGuard,
    ModuleScopeGuard,
    DefaultDenyAuthGuard,
    AccountLockoutService,
    WorkerDeviceSessionService,
  ],
})
export class AuthModule {}
