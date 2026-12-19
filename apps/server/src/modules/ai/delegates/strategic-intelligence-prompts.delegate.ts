import { type RevenueDataPoint, type ClientProfitability, type ServicePerformance, type SeasonalBucket, type InvoiceRow, type ExpenseRow, type BookingRow, type ServiceRow } from '../strategic-intelligence.service';

export type StrategicIntelligencePromptsHost = object;

export class StrategicIntelligencePromptsDelegate {
  constructor(private readonly _host?: StrategicIntelligencePromptsHost) {}

  buildMonthlyRevenue(invoices: InvoiceRow[], months: number): RevenueDataPoint[] {
    const now = new Date();
    const data: RevenueDataPoint[] = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);
      const monthInvoices = invoices.filter(inv => {
        if (!inv.createdAt) return false;
        const created = new Date(inv.createdAt);
        return created >= d && created <= monthEnd;
      });
      data.push({
        month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        revenue: monthInvoices.reduce((s, inv) => s + (inv.status === 'PAID' ? Number(inv.total) : 0), 0),
        invoiceCount: monthInvoices.length,
        paidCount: monthInvoices.filter(inv => inv.status === 'PAID').length,
      });
    }
    return data;
  }

  estimateRecurringRevenue(recurring: InvoiceRow[]): number {
    let monthly = 0;
    for (const r of recurring) {
      const items: Array<Record<string, unknown>> = Array.isArray(r.lineItems) ? r.lineItems : [];
      const invoiceTotal: number = items.reduce((s, item) => s + (Number(item.total) || 0), 0);
      switch (r.frequency) {
        case 'WEEKLY': monthly += invoiceTotal * 4.33; break;
        case 'BIWEEKLY': monthly += invoiceTotal * 2.17; break;
        case 'MONTHLY': monthly += invoiceTotal; break;
        case 'QUARTERLY': monthly += invoiceTotal / 3; break;
        case 'YEARLY': monthly += invoiceTotal / 12; break;
        default: monthly += invoiceTotal; break;
      }
    }
    return monthly;
  }

  buildForecastContext(
    monthlyData: RevenueDataPoint[],
    recurringMonthly: number,
    avgMonthlyExpenses: number,
    snapshot: { revenue: { outstandingAmount: number; outstandingCount: number; overdueAmount: number; overdueCount: number; monthlyRevenue: number }; bookings: { upcomingCount: number } },
    horizonDays: number,
  ): string {
    return `REVENUE FORECAST DATA — Caribbean Service Business (TTD)

MONTHLY REVENUE HISTORY (last ${monthlyData.length} months):
${monthlyData.map(m => `  ${m.month}: Revenue $${m.revenue.toFixed(0)} | ${m.invoiceCount} invoices | ${m.paidCount} paid`).join('\n')}

RECURRING REVENUE (estimated monthly): $${recurringMonthly.toFixed(0)}
AVERAGE MONTHLY EXPENSES: $${avgMonthlyExpenses.toFixed(0)}

CURRENT STATE:
Outstanding invoices: $${snapshot.revenue.outstandingAmount.toFixed(0)} (${snapshot.revenue.outstandingCount} invoices)
Overdue: $${snapshot.revenue.overdueAmount.toFixed(0)} (${snapshot.revenue.overdueCount} invoices)
Monthly revenue (current): $${snapshot.revenue.monthlyRevenue.toFixed(0)}
Upcoming bookings: ${snapshot.bookings.upcomingCount}

FORECAST HORIZON: ${horizonDays} days`;
  }

  computeClientProfitability(invoices: InvoiceRow[], expenses: ExpenseRow[]): ClientProfitability[] {
    const clientMap = new Map<string, ClientProfitability>();
    for (const inv of invoices) {
      if (!inv.contact) continue;
      const key = inv.contact.id;
      const existing = clientMap.get(key) ?? {
        contactId: key,
        name: `${inv.contact.firstName ?? ''} ${inv.contact.lastName ?? ''}`.trim() || 'Unknown',
        totalRevenue: 0,
        directExpenses: 0,
        invoiceCount: 0,
        avgInvoiceValue: 0,
        lastActivityDate: null,
      };
      existing.totalRevenue += Number(inv.total);
      existing.invoiceCount++;
      const paidDate = inv.paidAt ? new Date(inv.paidAt) : null;
      if (paidDate && (!existing.lastActivityDate || paidDate > existing.lastActivityDate)) {
        existing.lastActivityDate = paidDate;
      }
      clientMap.set(key, existing);
    }

    for (const exp of expenses) {
      if (exp.contactId && clientMap.has(exp.contactId)) {
        clientMap.get(exp.contactId)!.directExpenses += Number(exp.amount);
      }
    }

    const results = Array.from(clientMap.values());
    for (const r of results) {
      r.avgInvoiceValue = r.invoiceCount > 0 ? r.totalRevenue / r.invoiceCount : 0;
    }
    results.sort((a, b) => b.totalRevenue - a.totalRevenue);
    return results;
  }

  computeServicePerformance(invoices: InvoiceRow[], services: ServiceRow[]): ServicePerformance[] {
    const serviceMap = new Map<string, { name: string; revenue: number; units: number; count: number; duration: number }>();
    for (const s of services) {
      serviceMap.set(s.id, { name: s.name, revenue: 0, units: 0, count: 0, duration: s.duration || 60 });
    }

    for (const inv of invoices) {
      if (!inv.items) continue;
      for (const item of inv.items) {
        if (item.productId && serviceMap.has(item.productId)) {
          const entry = serviceMap.get(item.productId)!;
          entry.revenue += Number(item.total);
          entry.units += item.quantity;
          entry.count++;
        }
      }
    }

    return Array.from(serviceMap.values())
      .filter(s => s.count > 0)
      .map(s => ({
        name: s.name,
        totalRevenue: s.revenue,
        unitsSold: s.units,
        transactionCount: s.count,
        effectiveHourlyRate: s.duration > 0 ? (s.revenue / s.units) / (s.duration / 60) : 0,
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue);
  }

  summarizeExpenseCategories(expenses: ExpenseRow[]): string {
    const catMap = new Map<string, number>();
    for (const e of expenses) {
      const cat = e.category?.name || 'Uncategorized';
      catMap.set(cat, (catMap.get(cat) || 0) + Number(e.amount));
    }
    const sorted = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
    return sorted.slice(0, 8).map(([name, amount]) => `  ${name}: $${amount.toFixed(0)}`).join('\n') || '  No expenses recorded';
  }

  buildSeasonalBuckets(invoices: InvoiceRow[], bookings: BookingRow[]): SeasonalBucket[] {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];

    const revenueByMonth: Map<number, number[]> = new Map();
    const bookingsByMonth: Map<number, number[]> = new Map();

    for (let m = 0; m < 12; m++) {
      revenueByMonth.set(m, []);
      bookingsByMonth.set(m, []);
    }

    const yearMonthRev = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.status !== 'PAID' || !inv.createdAt) continue;
      const d = new Date(inv.createdAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      yearMonthRev.set(key, (yearMonthRev.get(key) || 0) + Number(inv.total));
    }
    for (const [key, total] of yearMonthRev) {
      const month = parseInt(key.split('-')[1]);
      revenueByMonth.get(month)!.push(total);
    }

    const yearMonthBook = new Map<string, number>();
    for (const b of bookings) {
      const d = new Date(b.startTime);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      yearMonthBook.set(key, (yearMonthBook.get(key) || 0) + 1);
    }
    for (const [key, count] of yearMonthBook) {
      const month = parseInt(key.split('-')[1]);
      bookingsByMonth.get(month)!.push(count);
    }

    return Array.from({ length: 12 }, (_, m) => {
      const revArr = revenueByMonth.get(m)!;
      const bookArr = bookingsByMonth.get(m)!;
      return {
        month: m + 1,
        monthName: monthNames[m],
        avgRevenue: revArr.length > 0 ? revArr.reduce((a, b) => a + b, 0) / revArr.length : 0,
        avgBookings: bookArr.length > 0 ? bookArr.reduce((a, b) => a + b, 0) / bookArr.length : 0,
        dataPoints: Math.max(revArr.length, bookArr.length),
      };
    });
  }

  revenueForecastPrompt(context: string, horizonDays: number): string {
    return `You are a financial forecasting analyst for a Caribbean service business.
Using historical revenue data, recurring revenue, outstanding invoices, and expense trends, produce a revenue forecast.

${context}

Respond in valid JSON:
{
  "summary": "Executive summary of the forecast",
  "currentMonthlyRun": 0.00,
  "projectedMonthlyAvg": 0.00,
  "periods": [
    { "label": "30 days", "projected": 0.00, "low": 0.00, "high": 0.00, "confidence": 0.8 },
    { "label": "60 days", "projected": 0.00, "low": 0.00, "high": 0.00, "confidence": 0.7 },
    { "label": "90 days", "projected": 0.00, "low": 0.00, "high": 0.00, "confidence": 0.6 }
  ],
  "confidenceLevel": "low|medium|high",
  "trend": "growing|stable|declining",
  "assumptions": ["assumption 1"],
  "risks": ["risk 1"],
  "recurringRevenue": 0.00,
  "recommendations": ["action 1"]
}`;
  }

  profitabilityPrompt(context: string): string {
    return `You are a profitability analyst for a Caribbean service business (TTD currency).
Analyze revenue versus expenses, client concentration, and margin performance.

${context}

Respond in valid JSON:
{
  "summary": "Executive profitability summary",
  "grossMarginPct": 0.0,
  "grossProfit": 0.00,
  "totalRevenue": 0.00,
  "totalExpenses": 0.00,
  "netMarginEstimate": 0.0,
  "clientBreakdown": [
    { "name": "Client Name", "revenue": 0, "marginEstimate": "high|medium|low", "recommendation": "..." }
  ],
  "serviceBreakdown": [
    { "name": "Service", "effectiveHourlyRate": 0, "profitability": "high|medium|low", "recommendation": "..." }
  ],
  "expenseInsights": ["insight 1"],
  "recommendations": ["recommendation 1"],
  "concentrationRisk": "low|medium|high",
  "concentrationDetail": "..."
}`;
  }

  pricingAdvisorPrompt(context: string): string {
    return `You are a pricing strategist for a Caribbean service business (TTD currency, Trinidad & Tobago market).
Analyze current pricing against demand, utilization, and market positioning.

${context}

Respond in valid JSON:
{
  "summary": "Overall pricing assessment",
  "overallStrategy": "Description of recommended pricing approach",
  "serviceRecommendations": [
    { "name": "Service Name", "currentPrice": 0, "suggestedPrice": 0, "reasoning": "...", "impact": "..." }
  ],
  "productRecommendations": [
    { "name": "Product Name", "currentPrice": 0, "suggestedPrice": 0, "reasoning": "...", "impact": "..." }
  ],
  "quickWins": ["quick win 1"],
  "bundleOpportunities": ["bundle idea 1"],
  "pricingPrinciples": ["principle 1"]
}`;
  }

  seasonalPatternPrompt(context: string): string {
    return `You are a business analytics expert specializing in Caribbean markets.
Analyze the monthly revenue and booking data to identify seasonal patterns, accounting for local events and cultural calendar.

${context}

Respond in valid JSON:
{
  "summary": "Overview of seasonal patterns found",
  "peakMonths": [{ "month": "Month Name", "reason": "Why it peaks", "avgRevenueIndex": 1.2 }],
  "slowMonths": [{ "month": "Month Name", "reason": "Why it slows", "avgRevenueIndex": 0.7 }],
  "patterns": [{ "pattern": "Description", "confidence": "high|medium|low", "actionable": true }],
  "recommendations": [{ "timing": "When", "action": "What to do", "expectedImpact": "..." }],
  "dataQuality": "strong|moderate|limited",
  "localFactors": ["Carnival", "Christmas season", "etc."]
}`;
  }

  opportunityScanPrompt(context: string): string {
    return `You are a growth strategist for a Caribbean service business.
Identify revenue opportunities, neglected leads, upsell potential, and quick wins.

${context}

Respond in valid JSON:
{
  "summary": "Overall opportunity assessment",
  "priority": "high|medium|low",
  "totalPotentialValue": 0.00,
  "opportunities": [
    { "type": "upsell|cross-sell|reactivation|conversion|expansion", "title": "...", "description": "...", "estimatedValue": 0, "effort": "low|medium|high", "priority": "high|medium|low" }
  ],
  "quickWins": [{ "action": "...", "expectedValue": 0, "timeframe": "this week|this month" }],
  "neglectedLeads": 0,
  "pendingQuoteValue": 0,
  "reactivationTargets": ["Client or lead to re-engage"],
  "recommendations": ["recommendation 1"]
}`;
  }

  riskScanPrompt(context: string): string {
    return `You are a business risk analyst for a Caribbean service business.
Identify cash flow threats, client churn signals, operational risks, and overdue cascades.

${context}

Respond in valid JSON:
{
  "summary": "Overall risk assessment",
  "riskLevel": "low|medium|high|critical",
  "riskScore": 0,
  "risks": [
    { "category": "cash_flow|churn|operational|compliance|concentration", "title": "...", "severity": "low|medium|high|critical", "description": "...", "impact": "...", "mitigation": "..." }
  ],
  "urgentActions": [{ "action": "...", "deadline": "immediate|this_week|this_month", "impact": "..." }],
  "mitigations": ["long-term mitigation 1"],
  "overdueTotal": 0,
  "overdueCount": 0,
  "cashFlowHealth": "healthy|watch|warning|critical"
}`;
  }

  weeklyPlanPrompt(context: string): string {
    return `You are a business productivity coach for a Caribbean entrepreneur.
Create a structured weekly plan covering ALL of these dimensions:
1. Revenue targets and collection actions (overdue invoices, quote follow-ups)
2. Client outreach and engagement (stale leads, upsell opportunities, retention)
3. Content schedule (draft posts to publish, content to create)
4. Booking optimization (preparation, scheduling gaps)
5. Project milestones and delivery tasks
6. Expense review and budget check

${context}

Respond in valid JSON:
{
  "summary": "Week at a glance",
  "weekOf": "YYYY-MM-DD",
  "topPriorities": [{ "priority": "...", "reason": "...", "deadline": "..." }],
  "dailyFocus": [
    { "day": "Monday", "theme": "Revenue Recovery", "tasks": ["task 1", "task 2"] },
    { "day": "Tuesday", "theme": "Client Engagement", "tasks": ["task 1"] },
    { "day": "Wednesday", "theme": "Content & Marketing", "tasks": ["task 1"] },
    { "day": "Thursday", "theme": "Delivery & Projects", "tasks": ["task 1"] },
    { "day": "Friday", "theme": "Review & Planning", "tasks": ["task 1"] }
  ],
  "revenueActions": [{ "action": "...", "expectedValue": 0, "urgency": "high|medium|low" }],
  "clientActions": [{ "action": "...", "client": "...", "type": "follow-up|upsell|retention" }],
  "contentPlan": [{ "action": "...", "channel": "...", "day": "..." }],
  "projectMilestones": [{ "project": "...", "milestone": "...", "dueDate": "..." }],
  "expenseReview": { "monthToDate": 0, "action": "..." },
  "operationalTasks": ["task 1"],
  "weeklyGoal": "One sentence goal for the week"
}`;
  }
}
