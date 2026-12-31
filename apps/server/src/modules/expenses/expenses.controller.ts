import { Body, Controller, Delete, Get, Header, Inject, Optional, Param, Patch, Post, Query, Res, ServiceUnavailableException, UseGuards, UseInterceptors } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ExpensesService } from './expenses.service';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { BusinessMemberGuard } from '../../core/auth/business-member.guard';
import { TeamAuditInterceptor, AuditAction } from '../../core/interceptors/team-audit.interceptor';
import { IdempotencyInterceptor } from '../../core/interceptors/idempotency.interceptor';
import { Response } from 'express';
import { DOCUMENT_INTELLIGENCE_PORT, type DocumentIntelligencePort } from '../../core/ports/document-intelligence.port';
import { CreateExpenseCategoryDto, CreateExpenseDto, ScanExpenseReceiptDto, UpdateExpenseDto, UpsertExpenseBudgetDto } from './dto/expenses.dto';
import { PlanLimitGuard, RequirePlanLimit } from '../subscriptions/plan-limit.guard';

@Controller('expenses')
export class ExpensesController {
  constructor(
    @Inject(ExpensesService) private readonly expenses: ExpensesService,
    @Optional() @Inject(DOCUMENT_INTELLIGENCE_PORT) private readonly injectedDocIntel?: DocumentIntelligencePort,
    @Inject(ModuleRef) private readonly moduleRef?: ModuleRef,
  ) {}

  private async resolveDocIntel(): Promise<DocumentIntelligencePort> {
    if (this.injectedDocIntel) return this.injectedDocIntel;
    if (this.moduleRef) {
      try {
        const viaPort = this.moduleRef.get<DocumentIntelligencePort>(DOCUMENT_INTELLIGENCE_PORT, { strict: false });
        if (viaPort) return viaPort;
      } catch (err) {
        void err;
      }
      try {
        const { DocumentIntelligenceService } = await import('../ai/document-intelligence.service');
        const viaClass = this.moduleRef.get<DocumentIntelligencePort>(DocumentIntelligenceService, { strict: false });
        if (viaClass) return viaClass;
      } catch (err) {
        void err;
      }
    }
    throw new ServiceUnavailableException('Document intelligence service is unavailable');
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses')
  listExpenses(
    @Param('businessId') businessId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('period') period?: string,
    @Query('categoryId') categoryId?: string,
    @Query('vendor') vendor?: string,
    @Query('search') search?: string,
    @Query('paymentMethod') paymentMethod?: string,
    @Query('tag') tag?: string,
    @Query('isRecurring') isRecurring?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.expenses.listExpenses(businessId, {
      startDate,
      endDate,
      period,
      categoryId,
      vendor,
      search,
      paymentMethod,
      tag,
      isRecurring: isRecurring !== undefined ? isRecurring === 'true' : undefined,
      status,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/summary')
  getExpenseSummary(
    @Param('businessId') businessId: string,
    @Query('period') period?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.expenses.getExpenseSummary(businessId, period, startDate, endDate);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/vendors')
  getVendorAnalytics(
    @Param('businessId') businessId: string,
    @Query('period') period?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.expenses.getVendorAnalytics(businessId, period, startDate, endDate);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/margin-analysis')
  getMarginAnalysis(
    @Param('businessId') businessId: string,
    @Query('period') period?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.expenses.getMarginAnalysis(businessId, period, startDate, endDate);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/by-project/:projectId')
  getExpensesByProject(
    @Param('businessId') businessId: string,
    @Param('projectId') projectId: string,
  ) {
    return this.expenses.getExpensesByEntity(businessId, 'projectId', projectId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/by-service/:serviceId')
  getExpensesByService(
    @Param('businessId') businessId: string,
    @Param('serviceId') serviceId: string,
  ) {
    return this.expenses.getExpensesByEntity(businessId, 'serviceId', serviceId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/recurring-candidates')
  getRecurringCandidates(
    @Param('businessId') businessId: string,
  ) {
    return this.expenses.detectRecurringCandidates(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/export')
  async exportCSV(
    @Param('businessId') businessId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('categoryId') categoryId?: string,
    @Res() res?: Response,
  ) {
    const csv = await this.expenses.exportExpensesCSV(businessId, { startDate, endDate, categoryId });
    res!.setHeader('Content-Type', 'text/csv');
    res!.setHeader('Content-Disposition', `attachment; filename=expenses-${new Date().toISOString().split('T')[0]}.csv`);
    res!.send(csv);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Header('Cache-Control', 'no-store')
  @Get('businesses/:businessId/expenses/:expenseId/receipt')
  getExpenseReceipt(
    @Param('businessId') businessId: string,
    @Param('expenseId') expenseId: string,
    @Query('download') download?: string,
    @Query('expiresIn') expiresIn?: string,
  ) {
    const parsedTtl =
      typeof expiresIn === 'string' && expiresIn.trim() !== '' ? Number(expiresIn) : undefined;
    return this.expenses.getExpenseReceiptReadUrl(businessId, expenseId, {
      download: download === '1' || download === 'true',
      expiresIn: parsedTtl !== undefined && Number.isFinite(parsedTtl) ? parsedTtl : undefined,
    });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expenses/:expenseId')
  getExpense(
    @Param('businessId') businessId: string,
    @Param('expenseId') expenseId: string,
  ) {
    return this.expenses.getExpense(businessId, expenseId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, BusinessMemberGuard, PlanLimitGuard)
  @RequireModuleScope('expenses', 'write')
  @RequirePlanLimit('expenses')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('expenses', 'expense_created', 'expense')
  @UseInterceptors(IdempotencyInterceptor) @Post('businesses/:businessId/expenses')
  createExpense(
    @Param('businessId') businessId: string,
    @Body() body: CreateExpenseDto,
  ) {
    return this.expenses.createExpense({ ...body, businessId });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, BusinessMemberGuard)
  @RequireModuleScope('expenses', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('expenses', 'expense_updated', 'expense')
  @UseInterceptors(IdempotencyInterceptor) @Patch('businesses/:businessId/expenses/:expenseId')
  updateExpense(
    @Param('businessId') businessId: string,
    @Param('expenseId') expenseId: string,
    @Body() body: UpdateExpenseDto,
  ) {
    return this.expenses.updateExpense({ ...body, businessId, expenseId });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, BusinessMemberGuard)
  @RequireModuleScope('expenses', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('expenses', 'expense_deleted', 'expense')
  @UseInterceptors(IdempotencyInterceptor) @Delete('businesses/:businessId/expenses/:expenseId')
  deleteExpense(
    @Param('businessId') businessId: string,
    @Param('expenseId') expenseId: string,
  ) {
    return this.expenses.deleteExpense(businessId, expenseId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expense-categories')
  listCategories(@Param('businessId') businessId: string) {
    return this.expenses.listCategories(businessId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @UseInterceptors(IdempotencyInterceptor) @Post('businesses/:businessId/expense-categories')
  createCategory(
    @Param('businessId') businessId: string,
    @Body() body: CreateExpenseCategoryDto,
  ) {
    return this.expenses.createCategory({ ...body, businessId });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @UseInterceptors(IdempotencyInterceptor) @Delete('businesses/:businessId/expense-categories/:categoryId')
  deleteCategory(
    @Param('businessId') businessId: string,
    @Param('categoryId') categoryId: string,
  ) {
    return this.expenses.deleteCategory(businessId, categoryId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @Get('businesses/:businessId/expense-budgets')
  listBudgets(
    @Param('businessId') businessId: string,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    return this.expenses.listBudgets(
      businessId,
      month ? parseInt(month, 10) : undefined,
      year ? parseInt(year, 10) : undefined,
    );
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @UseInterceptors(IdempotencyInterceptor) @Post('businesses/:businessId/expense-budgets')
  upsertBudget(
    @Param('businessId') businessId: string,
    @Body() body: UpsertExpenseBudgetDto,
  ) {
    return this.expenses.upsertBudget({ ...body, businessId });
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'write')
  @UseInterceptors(IdempotencyInterceptor) @Delete('businesses/:businessId/expense-budgets/:budgetId')
  deleteBudget(
    @Param('businessId') businessId: string,
    @Param('budgetId') budgetId: string,
  ) {
    return this.expenses.deleteBudget(businessId, budgetId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('expenses', 'read')
  @UseInterceptors(IdempotencyInterceptor) @Post('businesses/:businessId/expenses/extract-receipt')
  async extractReceipt(
    @Param('businessId') businessId: string,
    @Body() body: ScanExpenseReceiptDto,
  ) {
    const docIntel = await this.resolveDocIntel();
    const result = await docIntel.extractFromDocument({
      businessId,
      source: 'expense_receipt_upload',
      mimeType: 'image/jpeg',
      url: body.url,
      filename: body.filename || 'receipt.jpg',
    });
    return result;
  }
}
