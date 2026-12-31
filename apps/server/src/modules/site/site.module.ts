import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { STORE_ORDER_PORT } from '../../core/ports/store-order.port';
import { AiModule } from '../ai/ai.module';
import { PaymentsModule } from '../payments/payments.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CrmModule } from '../crm/crm.module';
import { CommerceModule } from '../commerce/commerce.module';
import { CatalogModule } from '../catalog/catalog.module';
import { LeadFormsModule } from '../lead-forms/lead-forms.module';
import { FinanceModule } from '../finance/finance.module';
import { PublicEventsModule } from '../public-events/public-events.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { SiteController } from './site.controller';
import { SiteService } from './site.service';
import { StoreOrderService } from './store-order.service';
import { PromoCodeService } from './promo-code.service';
import { IntakeService } from './intake.service';
import { QualificationService } from './qualification.service';
import { StorefrontConversionService } from './storefront-conversion.service';
import { StorefrontConversionScheduler } from './storefront-conversion.scheduler';
import { PresenceController } from './presence/presence.controller';
import { PresenceService } from './presence/presence.service';
import { PresenceOverviewService } from './presence/presence-overview.service';
import { StorefrontIntelligenceService } from './presence/storefront-intelligence.service';
import { StorefrontIntelligenceScheduler } from './presence/storefront-intelligence.scheduler';
import { CustomerReferralService } from './customer-referral.service';
import { CaseStudyService } from './case-study.service';
import { BrandSiteSetupService } from './brand-site-setup.service';
import { CustomDomainService } from './custom-domain.service';
import { ExternalWebsiteImporterService } from './external-website-importer.service';

@Module({
  imports: [
    PrismaModule,
    AiModule,
    SubscriptionsModule,
    PaymentsModule,
    NotificationsModule,
    CrmModule,
    CommerceModule,
    CatalogModule,
    LeadFormsModule,
    FinanceModule,
    forwardRef(() => PublicEventsModule),
  ],
  controllers: [SiteController, PresenceController],
  providers: [SiteService, BrandSiteSetupService, CustomDomainService, ExternalWebsiteImporterService, StoreOrderService, { provide: STORE_ORDER_PORT, useExisting: StoreOrderService }, PromoCodeService, IntakeService, QualificationService, StorefrontConversionService, StorefrontConversionScheduler, PresenceService, PresenceOverviewService, StorefrontIntelligenceService, StorefrontIntelligenceScheduler, CustomerReferralService, CaseStudyService],
  exports: [SiteService, BrandSiteSetupService, CustomDomainService, ExternalWebsiteImporterService, StoreOrderService, STORE_ORDER_PORT, PromoCodeService, IntakeService, QualificationService, StorefrontConversionService, PresenceService, PresenceOverviewService, StorefrontIntelligenceService, CustomerReferralService, CaseStudyService],
})
export class SiteModule {}
