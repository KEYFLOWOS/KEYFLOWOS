import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { GovernanceController } from './governance.controller';
import { GovernanceService } from './governance.service';
import { AuthorityMatrixController } from './authority-matrix.controller';
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyController } from './healthcare-privacy.controller';
import { HealthcarePrivacyService } from './healthcare-privacy.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [GovernanceController, AuthorityMatrixController, HealthcarePrivacyController],
  providers: [GovernanceService, AuthorityMatrixService, HealthcarePrivacyService],
  exports: [GovernanceService, AuthorityMatrixService, HealthcarePrivacyService],
})
export class GovernanceModule {}
