import {
  BadRequestException,
  Controller, Get, Inject, Optional, Param, Query, Res, UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ReportsService } from './reports.service';
import { LedgerReportingService, ReportBasis } from './ledger-reporting.service';
import {
  pnlToCsv, cashflowToCsv, balanceSheetToCsv, taxSummaryToCsv,
  arAgingToCsv, apAgingToCsv, dimensionToCsv,
  pnlToPdf, cashflowToPdf, balanceSheetToPdf, taxSummaryToPdf,
  arAgingToPdf, apAgingToPdf, dimensionToPdf, sendCsv, sendPdf,
} from './report-formatters';
import {
  beginOfZonedDay,
  DEFAULT_BUSINESS_TIMEZONE,
  endOfZonedDay,
  looksDateOnly,
} from '../finance/ledger-balance.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { PlanLimitGuard, RequirePlanLimit } from '../subscriptions/plan-limit.guard';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** The last instant a PostgreSQL timestamp can hold (end of year 9999). */
const MAX_POSTGRES_INSTANT_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

/**
 * Date-only query params (`YYYY-MM-DD`) used as inclusive upper bounds (`asOf`)
 * must include the full calendar day through `23:59:59.999Z`.
 * Otherwise `new Date('YYYY-MM-DD')` resolves to `00:00:00.000Z`, silently
 * dropping same-day transactions.
 */
export function parseInclusiveEndDate(value: string): Date {
  const trimmed = value.trim();
  return DATE_ONLY_RE.test(trimmed)
    ? new Date(`${trimmed}T23:59:59.999Z`)
    : new Date(trimmed);
}

export interface ParsedZonedRange {
  from: Date;
  to: Date;
  fromLabel: string;
  toLabel: string;
}

/**
 * V1-FU-REPORTS-ZONED-RANGE-SERVER (BUG-029, RND-REPORTS-ZONED-RANGE):
 * - Date-only `from`/`startDate` (`YYYY-MM-DD`) starts at local 00:00 in the
 *   business timezone (`beginOfZonedDay`).
 * - Date-only `to`/`endDate` (`YYYY-MM-DD`) ends at the last millisecond of
 *   that local day (`endOfZonedDay - 1 ms`, clamped to `9999-12-31T23:59:59.999Z`)
 *   so `lte` ledger readers cover the whole local day with zero overlap across
 *   adjacent ranges.
 * - Impossible calendar dates (e.g. `2026-02-31`) throw `400 BadRequestException`.
 * - Full ISO timestamps keep their exact instant unchanged.
 * - `fromLabel` and `toLabel` preserve the requested calendar days for CSV/PDF names.
 */
export function parseZonedRange(
  start?: string,
  end?: string,
  timeZone?: string | null,
): ParsedZonedRange {
  const now = new Date();
  const rawStart = start?.trim();
  const rawEnd = end?.trim();

  let from: Date;
  let fromLabel: string;
  if (rawStart) {
    if (looksDateOnly(rawStart)) {
      from = beginOfZonedDay(rawStart, timeZone);
      fromLabel = rawStart;
    } else {
      from = new Date(rawStart);
      if (Number.isNaN(from.getTime())) {
        throw new BadRequestException('Invalid startDate/endDate');
      }
      fromLabel = from.toISOString().slice(0, 10);
    }
  } else {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
    fromLabel = from.toISOString().slice(0, 10);
  }

  let to: Date;
  let toLabel: string;
  if (rawEnd) {
    if (looksDateOnly(rawEnd)) {
      const nextDayStart = endOfZonedDay(rawEnd, timeZone);
      to = new Date(Math.min(MAX_POSTGRES_INSTANT_MS, nextDayStart.getTime() - 1));
      toLabel = rawEnd;
    } else {
      to = new Date(rawEnd);
      if (Number.isNaN(to.getTime())) {
        throw new BadRequestException('Invalid startDate/endDate');
      }
      toLabel = to.toISOString().slice(0, 10);
    }
  } else {
    to = now;
    toLabel = to.toISOString().slice(0, 10);
  }

  return { from, to, fromLabel, toLabel };
}

function parseBasis(v?: string): ReportBasis {
  return v === 'cash' ? 'cash' : 'accrual';
}

const pickAsOf = (asOf?: string, to?: string) => asOf ?? to;

/**
 * V1-81 (FOLLOW3-A7-MONEY-REPORTS, owner ruling D-57; SEC-V37b-1 residual):
 * every report that carries revenue, receivables or the cash they bring in
 * (the AI report, P&L, cash flow, balance sheet, tax summary, AR aging and
 * revenue-by, each in every format) needs revenue:read, the gate of the
 * commerce revenue reads and the trial balance. ModuleScopeGuard refuses
 * before the handler runs, so a refused member reaches no read. ap-aging and
 * expense-by carry no revenue and declare no scope (the guard lets a handler
 * without RequireModuleScope through).
 */
@Controller()
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class ReportsController {
  constructor(
    @Inject(ReportsService) private readonly reports: ReportsService,
    @Inject(LedgerReportingService) private readonly ledger: LedgerReportingService,
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
  ) {}

  /**
   * Accept either `startDate`/`endDate` (legacy) or `from`/`to` (FIN4 spec),
   * resolving date-only bounds in the business's configured timezone.
   */
  private async pickRange(
    businessId: string,
    start?: string,
    end?: string,
    from?: string,
    to?: string,
  ): Promise<ParsedZonedRange> {
    const rawStart = (start ?? from)?.trim();
    const rawEnd = (end ?? to)?.trim();
    let timeZone: string | null | undefined = DEFAULT_BUSINESS_TIMEZONE;
    if ((rawStart && looksDateOnly(rawStart)) || (rawEnd && looksDateOnly(rawEnd))) {
      if (this.prisma?.client?.business) {
        const business = await this.prisma.client.business.findUnique({
          where: { id: businessId },
          select: { timezone: true },
        });
        timeZone = business?.timezone ?? DEFAULT_BUSINESS_TIMEZONE;
      }
    }
    return parseZonedRange(rawStart, rawEnd, timeZone);
  }

  // ---------- Legacy AI report (frontend back-compat) ----------
  @Get('businesses/:businessId/reports/generate')
  @UseGuards(PlanLimitGuard)
  @RequireModuleScope('revenue', 'read')
  @RequirePlanLimit('reports')
  async generateReport(
    @Param('businessId') businessId: string,
    @Query('type') type: string = 'executive',
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('compare') compare?: string,
  ) {
    return this.reports.generateReport(businessId, type, startDate, endDate, compare === 'true');
  }

  // ---------- FIN4: Ledger-derived reports ----------

  @Get('businesses/:businessId/reports/pnl')
  @RequireModuleScope('revenue', 'read')
  async pnl(
    @Param('businessId') businessId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('from') fromQ?: string,
    @Query('to') toQ?: string,
    @Query('basis') basis?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const { from, to, fromLabel, toLabel } = await this.pickRange(businessId, startDate, endDate, fromQ, toQ);
    const r = await this.ledger.getPnl(businessId, from, to, parseBasis(basis));
    if (format === 'csv') return sendCsv(res!, `pnl-${fromLabel}_${toLabel}`, pnlToCsv(r));
    if (format === 'pdf') return sendPdf(res!, `pnl-${fromLabel}_${toLabel}`, await pnlToPdf(r));
    return r;
  }

  @Get('businesses/:businessId/reports/cashflow')
  @RequireModuleScope('revenue', 'read')
  async cashflow(
    @Param('businessId') businessId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('from') fromQ?: string,
    @Query('to') toQ?: string,
    @Query('basis') basis?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const { from, to, fromLabel, toLabel } = await this.pickRange(businessId, startDate, endDate, fromQ, toQ);
    const r = await this.ledger.getCashflow(businessId, from, to, parseBasis(basis));
    if (format === 'csv') return sendCsv(res!, `cashflow-${fromLabel}_${toLabel}`, cashflowToCsv(r));
    if (format === 'pdf') return sendPdf(res!, `cashflow-${fromLabel}_${toLabel}`, await cashflowToPdf(r));
    return r;
  }

  @Get('businesses/:businessId/reports/balance-sheet')
  @RequireModuleScope('revenue', 'read')
  async balanceSheet(
    @Param('businessId') businessId: string,
    @Query('asOf') asOf?: string,
    @Query('to') toQ?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const dateStr = pickAsOf(asOf, toQ);
    const date = dateStr ? parseInclusiveEndDate(dateStr) : new Date();
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid asOf');
    const r = await this.ledger.getBalanceSheet(businessId, date);
    if (format === 'csv') return sendCsv(res!, `balance-sheet-${date.toISOString().slice(0, 10)}`, balanceSheetToCsv(r));
    if (format === 'pdf') return sendPdf(res!, `balance-sheet-${date.toISOString().slice(0, 10)}`, await balanceSheetToPdf(r));
    return r;
  }

  @Get('businesses/:businessId/reports/tax-summary')
  @RequireModuleScope('revenue', 'read')
  async taxSummary(
    @Param('businessId') businessId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('from') fromQ?: string,
    @Query('to') toQ?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const { from, to, fromLabel, toLabel } = await this.pickRange(businessId, startDate, endDate, fromQ, toQ);
    const r = await this.ledger.getTaxSummary(businessId, from, to);
    if (format === 'csv') return sendCsv(res!, `tax-${fromLabel}_${toLabel}`, taxSummaryToCsv(r));
    if (format === 'pdf') return sendPdf(res!, `tax-${fromLabel}_${toLabel}`, await taxSummaryToPdf(r));
    return r;
  }

  @Get('businesses/:businessId/reports/ar-aging')
  @RequireModuleScope('revenue', 'read')
  async arAging(
    @Param('businessId') businessId: string,
    @Query('asOf') asOf?: string,
    @Query('to') toQ?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const dateStr = pickAsOf(asOf, toQ);
    const date = dateStr ? parseInclusiveEndDate(dateStr) : new Date();
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid asOf');
    const r = await this.ledger.getArAging(businessId, date);
    if (format === 'csv') return sendCsv(res!, `ar-aging-${date.toISOString().slice(0, 10)}`, arAgingToCsv(r));
    if (format === 'pdf') return sendPdf(res!, `ar-aging-${date.toISOString().slice(0, 10)}`, await arAgingToPdf(r));
    return r;
  }

  @Get('businesses/:businessId/reports/ap-aging')
  async apAging(
    @Param('businessId') businessId: string,
    @Query('asOf') asOf?: string,
    @Query('to') toQ?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const dateStr = pickAsOf(asOf, toQ);
    const date = dateStr ? parseInclusiveEndDate(dateStr) : new Date();
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid asOf');
    const r = await this.ledger.getApAging(businessId, date);
    if (format === 'csv') return sendCsv(res!, `ap-aging-${date.toISOString().slice(0, 10)}`, apAgingToCsv(r));
    if (format === 'pdf') return sendPdf(res!, `ap-aging-${date.toISOString().slice(0, 10)}`, await apAgingToPdf(r));
    return r;
  }

  @Get('businesses/:businessId/reports/revenue-by')
  @RequireModuleScope('revenue', 'read')
  async revenueBy(
    @Param('businessId') businessId: string,
    @Query('dimension') dimension?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('from') fromQ?: string,
    @Query('to') toQ?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    if (!dimension || !['customer', 'product', 'service', 'source'].includes(dimension)) {
      throw new BadRequestException('dimension query param required: customer | product | service | source');
    }
    const { from, to, fromLabel, toLabel } = await this.pickRange(businessId, startDate, endDate, fromQ, toQ);
    const rows = await this.ledger.getRevenueBy(businessId, dimension as 'customer' | 'product' | 'service' | 'source', from, to);
    const title = `Revenue by ${dimension}`;
    if (format === 'csv') return sendCsv(res!, `revenue-by-${dimension}`, dimensionToCsv(title, rows));
    if (format === 'pdf') return sendPdf(res!, `revenue-by-${dimension}`, await dimensionToPdf(title, `${fromLabel} → ${toLabel}`, rows));
    return { dimension, rows };
  }

  @Get('businesses/:businessId/reports/expense-by')
  async expenseBy(
    @Param('businessId') businessId: string,
    @Query('dimension') dimension?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('from') fromQ?: string,
    @Query('to') toQ?: string,
    @Query('format') format?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    if (!dimension || !['vendor', 'category', 'project'].includes(dimension)) {
      throw new BadRequestException('dimension query param required: vendor | category | project');
    }
    const { from, to, fromLabel, toLabel } = await this.pickRange(businessId, startDate, endDate, fromQ, toQ);
    const rows = await this.ledger.getExpenseBy(businessId, dimension as 'vendor' | 'category' | 'project', from, to);
    const title = `Expense by ${dimension}`;
    if (format === 'csv') return sendCsv(res!, `expense-by-${dimension}`, dimensionToCsv(title, rows));
    if (format === 'pdf') return sendPdf(res!, `expense-by-${dimension}`, await dimensionToPdf(title, `${fromLabel} → ${toLabel}`, rows));
    return { dimension, rows };
  }
}
