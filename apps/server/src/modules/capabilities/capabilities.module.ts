import { Module } from '@nestjs/common';
import { CapabilitiesController } from './capabilities.controller';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { CapabilityContractService } from './capability-contract.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

@Module({
  controllers: [CapabilitiesController, ReusableCapabilitiesController],
  providers: [CapabilityContractService, NonPhiBoundaryService],
  exports: [CapabilityContractService, NonPhiBoundaryService],
})
export class CapabilitiesModule {}
