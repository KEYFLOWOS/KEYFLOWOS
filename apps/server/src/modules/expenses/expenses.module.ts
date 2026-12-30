import { Module } from '@nestjs/common';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { BillsController } from './bills.controller';
import { RecurringExpensesController } from './recurring-expenses.controller';
import { RecurringExpenseService } from './recurring-expense.service';
import { FinanceModule } from '../finance/finance.module';
import { TimelineModule } from '../timeline/timeline.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { PlanLimitGuard } from '../subscriptions/plan-limit.guard';

@Module({
  imports: [FinanceModule, TimelineModule, SubscriptionsModule],
  controllers: [ExpensesController, BillsController, RecurringExpensesController],
  providers: [ExpensesService, RecurringExpenseService, PlanLimitGuard],
  exports: [ExpensesService, RecurringExpenseService],
})
export class ExpensesModule {}
