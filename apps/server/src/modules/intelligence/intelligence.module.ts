import { Global, Module } from '@nestjs/common';
import { BUSINESS_INTELLIGENCE_PORT } from '../../core/ports/business-intelligence.port';
import { IntelligenceController } from './intelligence.controller';
import { BusinessIntelligenceController } from './business-intelligence.controller';
import { RulesService } from './rules.service';
import { SignalsService } from './signals.service';
import { CommandBridgeService } from './command-bridge.service';
import { HealthScoreService } from './health-score.service';
import { ScheduledScansService } from './scheduled-scans.service';
import { EntityResolverService } from './entity-resolver.service';
import { BusinessIntelligenceService } from './business-intelligence.service';
import { KeyExecutiveModeController } from './key-executive-mode.controller';
import { KeyExecutiveModeService } from './key-executive-mode.service';
import { BlueprintModule } from '../blueprint/blueprint.module';
import { TemporalFlowModule } from '../temporal-flow/temporal-flow.module';
import { BusinessGenomeModule } from '../business-genome/business-genome.module';
import { BusinessAssetsModule } from '../business-assets/business-assets.module';

@Global()
@Module({
  imports: [BlueprintModule, TemporalFlowModule, BusinessGenomeModule, BusinessAssetsModule],
  controllers: [IntelligenceController, BusinessIntelligenceController, KeyExecutiveModeController],
  providers: [
    RulesService,
    SignalsService,
    CommandBridgeService,
    HealthScoreService,
    ScheduledScansService,
    EntityResolverService,
    BusinessIntelligenceService,
    { provide: BUSINESS_INTELLIGENCE_PORT, useExisting: BusinessIntelligenceService },
    KeyExecutiveModeService,
  ],
  exports: [
    RulesService,
    SignalsService,
    CommandBridgeService,
    HealthScoreService,
    ScheduledScansService,
    EntityResolverService,
    BusinessIntelligenceService,
    BUSINESS_INTELLIGENCE_PORT,
    KeyExecutiveModeService,
  ],
})
export class IntelligenceModule {}
