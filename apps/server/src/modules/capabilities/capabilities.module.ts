import { Module } from '@nestjs/common';
import { CapabilitiesController } from './capabilities.controller';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { BusinessCapabilityProfileController } from './business-capability-profile.controller';
import { CapabilityContractService } from './capability-contract.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { CapabilityAiToolsService } from './capability-ai-tools.service';
import { BusinessCapabilityProfileService } from './business-capability-profile.service';
import { CapabilityGuard } from './capability.guard';

@Module({
  controllers: [CapabilitiesController, ReusableCapabilitiesController, BusinessCapabilityProfileController],
  providers: [
    CapabilityContractService,
    NonPhiBoundaryService,
    WorkspaceCapabilityStoreService,
    CapabilityAiToolsService,
    // ATLAS-E6: the per-business engine switch and its route guard (E2-E5 use them).
    BusinessCapabilityProfileService,
    CapabilityGuard,
  ],
  exports: [
    CapabilityContractService,
    NonPhiBoundaryService,
    WorkspaceCapabilityStoreService,
    CapabilityAiToolsService,
    BusinessCapabilityProfileService,
    CapabilityGuard,
  ],
})
export class CapabilitiesModule {}
