import { Global, Module } from '@nestjs/common';
import { SupabaseAuthService } from './supabase-auth.service';
import { SupabaseAdminService } from './supabase-admin.service';
import { AuthGuard } from './auth.guard';
import { AdminGuard } from './admin.guard';
import { BusinessGuard } from './business.guard';
import { OptionalAuthGuard } from './optional-auth.guard';
import { ModuleScopeGuard } from './module-scope.guard';
import { AccountLockoutService } from './account-lockout.service';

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
    AccountLockoutService,
  ],
  exports: [
    SupabaseAuthService,
    SupabaseAdminService,
    AuthGuard,
    AdminGuard,
    BusinessGuard,
    OptionalAuthGuard,
    ModuleScopeGuard,
    AccountLockoutService,
  ],
})
export class AuthModule {}
