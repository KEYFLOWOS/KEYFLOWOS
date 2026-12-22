import { Module } from '@nestjs/common';
import { GrowthIntelligenceController } from './growth-intelligence.controller';
import { CustomerJourneyService } from './customer-journey.service';
import { AttributionService } from './attribution.service';
import { GrowthIntelligenceService } from './growth-intelligence.service';
import { JourneyListenerService } from './journey-listener.service';
import { GrowthIntelligenceSchedulerService } from './growth-intelligence-scheduler.service';

@Module({
  imports: [],
  controllers: [GrowthIntelligenceController],
  providers: [
    CustomerJourneyService,
    AttributionService,
    GrowthIntelligenceService,
    JourneyListenerService,
    GrowthIntelligenceSchedulerService,
  ],
  exports: [
    CustomerJourneyService,
    AttributionService,
    GrowthIntelligenceService,
    GrowthIntelligenceSchedulerService,
  ],
})
export class GrowthIntelligenceModule {}
