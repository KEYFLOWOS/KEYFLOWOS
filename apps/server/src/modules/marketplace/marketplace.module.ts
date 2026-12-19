// @keyflow:dormant — UI surface gated by featureFlags (KEY-9 cleanup target).
import { Module, forwardRef } from '@nestjs/common';
import { MarketplaceController } from './marketplace.controller';
import { MarketplacePublicController } from './marketplace-public.controller';
import { MarketplaceService } from './marketplace.service';
import { QuickSaleService } from './quick-sale.service';
import { FulfillmentRoutingService } from './fulfillment-routing.service';
import { CommerceIntegrationService } from './commerce-integration.service';
import { StoreOrderRoutingListener } from './store-order-routing.listener';
import { InventoryLotsController, ProductUnitsController } from './inventory-lots.controller';
import { InventoryLotsService } from './inventory-lots.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CrmModule } from '../crm/crm.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { FinanceModule } from '../finance/finance.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

@Module({
  imports: [PrismaModule, NotificationsModule, forwardRef(() => CrmModule), ExpensesModule, FinanceModule, SubscriptionsModule],
  controllers: [MarketplaceController, MarketplacePublicController, InventoryLotsController, ProductUnitsController],
  // ATLAS-E5: InventoryLotsService (lots and product units); NonPhiBoundaryService for its Non-PHI text checks.
  providers: [MarketplaceService, QuickSaleService, FulfillmentRoutingService, CommerceIntegrationService, StoreOrderRoutingListener, InventoryLotsService, NonPhiBoundaryService],
  exports: [MarketplaceService, QuickSaleService, FulfillmentRoutingService, CommerceIntegrationService, InventoryLotsService],
})
export class MarketplaceModule {}
