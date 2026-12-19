import { Module } from '@nestjs/common';
import { CapabilitiesController } from './capabilities.controller';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { CapabilityContractService } from './capability-contract.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { CapabilityAiToolsService } from './capability-ai-tools.service';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';

@Module({
  controllers: [CapabilitiesController, ReusableCapabilitiesController, MembershipController],
  providers: [
    CapabilityContractService,
    NonPhiBoundaryService,
    WorkspaceCapabilityStoreService,
    CapabilityAiToolsService,
    MembershipService,
  ],
  exports: [
    CapabilityContractService,
    NonPhiBoundaryService,
    WorkspaceCapabilityStoreService,
    CapabilityAiToolsService,
  ],
})
export class CapabilitiesModule {}
