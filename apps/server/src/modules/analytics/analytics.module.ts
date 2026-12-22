import { Global, Module } from '@nestjs/common';
import { ANALYTICS_ENGINE_PORT } from '../../core/ports/domain-ports';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsEngineService } from './analytics-engine.service';
import { ProjectionService } from './projection.service';
import { GrowthInsightGeneratorService } from './growth-insight-generator.service';
import { MaturityAssessmentService } from './maturity-assessment.service';
import { AnalyticsSchedulerService } from './analytics-scheduler.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

@Global()
@Module({
  imports: [PrismaModule, SubscriptionsModule],
  controllers: [AnalyticsController],
  providers: [
    AnalyticsEngineService,
    { provide: ANALYTICS_ENGINE_PORT, useExisting: AnalyticsEngineService },
    ProjectionService,
    GrowthInsightGeneratorService,
    MaturityAssessmentService,
    AnalyticsSchedulerService,
  ],
  exports: [
    AnalyticsEngineService,
    ANALYTICS_ENGINE_PORT,
    ProjectionService,
    GrowthInsightGeneratorService,
    MaturityAssessmentService,
  ],
})
export class AnalyticsModule {}
