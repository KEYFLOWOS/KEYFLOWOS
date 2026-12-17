import { Module } from '@nestjs/common';
import { CapabilitiesController } from './capabilities.controller';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { CapabilityContractService } from './capability-contract.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { CapabilityAiToolsService } from './capability-ai-tools.service';
import { CadenceController } from './cadence.controller';
import { CadenceService } from './cadence.service';

@Module({
  controllers: [CapabilitiesController, ReusableCapabilitiesController, CadenceController],
  providers: [
    CapabilityContractService,
    NonPhiBoundaryService,
    WorkspaceCapabilityStoreService,
    CapabilityAiToolsService,
    CadenceService,
  ],
  exports: [
    CapabilityContractService,
    NonPhiBoundaryService,
    WorkspaceCapabilityStoreService,
    CapabilityAiToolsService,
    CadenceService,
  ],
})
export class CapabilitiesModule {}
