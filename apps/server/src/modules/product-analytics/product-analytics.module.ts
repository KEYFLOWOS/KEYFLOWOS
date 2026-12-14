import { Module } from '@nestjs/common';
import { ProductAnalyticsController } from './product-analytics.controller';
import { ProductAnalyticsService } from './product-analytics.service';
import { FrictionLedgerService } from './friction-ledger.service';
import { CompoundingIntelligenceService } from './compounding-intelligence.service';
import { CrossTenantPriorsService } from './cross-tenant-priors.service';

@Module({
  controllers: [ProductAnalyticsController],
  providers: [
    ProductAnalyticsService,
    FrictionLedgerService,
    CompoundingIntelligenceService,
    CrossTenantPriorsService,
  ],
  exports: [
    ProductAnalyticsService,
    FrictionLedgerService,
    CompoundingIntelligenceService,
    CrossTenantPriorsService,
  ],
})
export class ProductAnalyticsModule {}
