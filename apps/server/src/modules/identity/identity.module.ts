import { Module } from '@nestjs/common';
import { IDENTITY_BOOTSTRAP_PORT } from '../../core/ports/platform-ports';
import { IdentityController } from './identity.controller';
import { TenantMfaController } from './tenant-mfa.controller';
import { IdentityService } from './identity.service';
import { IdentitySignupService } from './identity-signup.service';
import { BusinessContextService } from './business-context.service';
import { AuthSecurityService } from './auth-security.service';
import { TenantMfaService } from './tenant-mfa.service';
import { IdentityPasswordService } from './identity-password.service';
import { PasswordPolicyService } from './password-policy.service';
import { FoundingMembershipService } from './founding-membership.service';
import { LegacyModulesService } from './legacy-modules.service';
import { AiModule } from '../ai/ai.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { BlueprintModule } from '../blueprint/blueprint.module';
import { PrismaModule } from '../../core/prisma/prisma.module';

@Module({
  imports: [AiModule, NotificationsModule, BlueprintModule, PrismaModule],
  controllers: [IdentityController, TenantMfaController],
  providers: [
    IdentityPasswordService,
    IdentityService,
    { provide: IDENTITY_BOOTSTRAP_PORT, useExisting: IdentityService },
    IdentitySignupService,
    BusinessContextService,
    AuthSecurityService,
    TenantMfaService,
    PasswordPolicyService,
    FoundingMembershipService,
    LegacyModulesService,
  ],
  exports: [
    IdentityService,
    IDENTITY_BOOTSTRAP_PORT,
    IdentitySignupService,
    BusinessContextService,
    AuthSecurityService,
    TenantMfaService,
    PasswordPolicyService,
    FoundingMembershipService,
    LegacyModulesService,
  ],
})
export class IdentityModule {}
