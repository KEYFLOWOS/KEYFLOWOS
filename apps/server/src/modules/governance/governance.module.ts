import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { GovernanceController } from './governance.controller';
import { GovernanceService } from './governance.service';
import { AuthorityMatrixController } from './authority-matrix.controller';
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyController } from './healthcare-privacy.controller';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { MeetingSecretaryController } from './meeting-secretary.controller';
import { MeetingSecretaryService } from './meeting-secretary.service';
import { RelationshipCrmController } from './relationship-crm.controller';
import { RelationshipCrmService } from './relationship-crm.service';
import { BoardPackRegistersController } from './board-pack-registers.controller';
import { BoardPackRegistersService } from './board-pack-registers.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    GovernanceController,
    AuthorityMatrixController,
    HealthcarePrivacyController,
    MeetingSecretaryController,
    RelationshipCrmController,
    BoardPackRegistersController,
  ],
  providers: [
    GovernanceService,
    AuthorityMatrixService,
    HealthcarePrivacyService,
    MeetingSecretaryService,
    RelationshipCrmService,
    BoardPackRegistersService,
  ],
  exports: [
    GovernanceService,
    AuthorityMatrixService,
    HealthcarePrivacyService,
    MeetingSecretaryService,
    RelationshipCrmService,
    BoardPackRegistersService,
  ],
})
export class GovernanceModule {}
