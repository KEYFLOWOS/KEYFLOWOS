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
import { DeterministicKeyController } from './deterministic-key.controller';
import { DeterministicKeyService } from './deterministic-key.service';
import { CognitiveKernelsController } from './cognitive-kernels.controller';
import { CognitiveKernelsService } from './cognitive-kernels.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    GovernanceController,
    AuthorityMatrixController,
    HealthcarePrivacyController,
    MeetingSecretaryController,
    RelationshipCrmController,
    BoardPackRegistersController,
    DeterministicKeyController,
    CognitiveKernelsController,
  ],
  providers: [
    GovernanceService,
    AuthorityMatrixService,
    HealthcarePrivacyService,
    MeetingSecretaryService,
    RelationshipCrmService,
    BoardPackRegistersService,
    DeterministicKeyService,
    CognitiveKernelsService,
  ],
  exports: [
    GovernanceService,
    AuthorityMatrixService,
    HealthcarePrivacyService,
    MeetingSecretaryService,
    RelationshipCrmService,
    BoardPackRegistersService,
    DeterministicKeyService,
    CognitiveKernelsService,
  ],
})
export class GovernanceModule {}
