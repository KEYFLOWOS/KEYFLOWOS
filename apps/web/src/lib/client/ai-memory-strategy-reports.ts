import { API_BASE } from "../api";
import { apiGetSimple, type ApiResult, apiPut, apiDelete, apiPostSimple } from "./transport";

// ---
// AI MEMORY & PREFERENCES
// ---

export type AiMemoryCategory =
  | 'goals'
  | 'tone'
  | 'riskTolerance'
  | 'outreachStyle'
  | 'reportingCadence'
  | 'priorities'
  | 'bottlenecks'
  | 'corrections'
  | 'patterns'
  | 'preferences';

export interface AiMemoryEntry {
  id: string;
  category: string;
  key: string;
  value: string;
  confidence: number;
  source: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiMemoryContextBlock {
  goals: string[];
  tone: string | null;
  riskTolerance: string | null;
  outreachStyle: string | null;
  reportingCadence: string | null;
  priorities: string[];
  bottlenecks: string[];
  corrections: string[];
  patterns: string[];
}

export async function fetchAiMemory(businessId: string, category?: string): Promise<ApiResult<{ memories: AiMemoryEntry[] }>> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return apiGetSimple<{ memories: AiMemoryEntry[] }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/memory${qs}`);
}

export async function upsertAiMemory(
  businessId: string,
  entry: { category: AiMemoryCategory; key: string; value: string; confidence?: number },
): Promise<ApiResult<{ memory: AiMemoryEntry }>> {
  return apiPut<{ memory: AiMemoryEntry }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/memory`, entry);
}

export async function upsertAiMemoryBulk(
  businessId: string,
  entries: Array<{ category: AiMemoryCategory; key: string; value: string; confidence?: number }>,
): Promise<ApiResult<{ memories: AiMemoryEntry[] }>> {
  return apiPut<{ memories: AiMemoryEntry[] }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/memory/bulk`, { entries });
}

export async function deleteAiMemory(
  businessId: string,
  category: string,
  key: string,
): Promise<ApiResult<{ deleted: boolean }>> {
  return apiDelete<{ deleted: boolean }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/memory/${encodeURIComponent(category)}/${encodeURIComponent(key)}`);
}

export async function fetchAiMemoryContext(businessId: string): Promise<ApiResult<AiMemoryContextBlock>> {
  return apiGetSimple<AiMemoryContextBlock>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/memory/context`);
}

export async function summarizeAiPatterns(businessId: string): Promise<ApiResult<{ patterns: string[] }>> {
  return apiPostSimple<{ patterns: string[] }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/memory/summarize-patterns`, {});
}

// ---
// STRATEGIC INTELLIGENCE & FORECASTING
// ---

export interface StrategicDashboard {
  momentumScore: number;
  monthlyRevenue: number;
  outstandingRevenue: number;
  overdueInvoices: number;
  overdueAmount: number;
  activeProjects: number;
  overdueTaskCount: number;
  upcomingBookings: number;
  staleLeads: number;
  pendingQuotes: number;
  pendingQuoteValue: number;
  expensesThisMonth: number;
  utilizationRate: number;
}

export interface RevenueForecastPeriod {
  label: string;
  projected: number;
  low: number;
  high: number;
  confidence: number;
}

export interface RevenueForecast {
  summary: string;
  currentMonthlyRun: number;
  projectedMonthlyAvg: number;
  periods: RevenueForecastPeriod[];
  confidenceLevel: string;
  trend: string;
  assumptions: string[];
  risks: string[];
  recurringRevenue: number;
  recommendations: string[];
  dataQuality?: string;
}

export interface ProfitabilityAnalysis {
  summary: string;
  grossMarginPct: number;
  grossProfit: number;
  totalRevenue: number;
  totalExpenses: number;
  netMarginEstimate: number;
  clientBreakdown: Array<{ name: string; revenue: number; marginEstimate: string; recommendation: string }>;
  serviceBreakdown: Array<{ name: string; effectiveHourlyRate: number; profitability: string; recommendation: string }>;
  expenseInsights: string[];
  recommendations: string[];
  concentrationRisk: string;
  concentrationDetail: string;
  dataQuality?: string;
}

export interface PricingAdvisorResult {
  summary: string;
  overallStrategy: string;
  serviceRecommendations: Array<{ name: string; currentPrice: number; suggestedPrice: number; reasoning: string; impact: string }>;
  productRecommendations: Array<{ name: string; currentPrice: number; suggestedPrice: number; reasoning: string; impact: string }>;
  quickWins: string[];
  bundleOpportunities: string[];
  pricingPrinciples: string[];
  dataQuality?: string;
}

export interface SeasonalPatterns {
  summary: string;
  peakMonths: Array<{ month: string; reason: string; avgRevenueIndex: number }>;
  slowMonths: Array<{ month: string; reason: string; avgRevenueIndex: number }>;
  patterns: Array<{ pattern: string; confidence: string; actionable: boolean }>;
  recommendations: Array<{ timing: string; action: string; expectedImpact: string }>;
  dataQuality: string;
  localFactors: string[];
}

export interface OpportunityScan {
  summary: string;
  priority: string;
  totalPotentialValue: number;
  opportunities: Array<{ type: string; title: string; description: string; estimatedValue: number; effort: string; priority: string }>;
  quickWins: Array<{ action: string; expectedValue: number; timeframe: string }>;
  neglectedLeads: number;
  pendingQuoteValue: number;
  reactivationTargets: string[];
  recommendations: string[];
  dataQuality?: string;
}

export interface RiskScan {
  summary: string;
  riskLevel: string;
  riskScore: number;
  risks: Array<{ category: string; title: string; severity: string; description: string; impact: string; mitigation: string }>;
  urgentActions: Array<{ action: string; deadline: string; impact: string }>;
  mitigations: string[];
  overdueTotal: number;
  overdueCount: number;
  cashFlowHealth: string;
  dataQuality?: string;
}

export interface WeeklyPlan {
  summary: string;
  weekOf: string;
  topPriorities: Array<{ priority: string; reason: string; deadline: string }>;
  dailyFocus: Array<{ day: string; theme: string; tasks: string[] }>;
  revenueActions: Array<{ action: string; expectedValue: number; urgency: string }>;
  clientActions: Array<{ action: string; client: string; type: string }>;
  contentPlan: Array<{ action: string; channel: string; day: string }>;
  projectMilestones: Array<{ project: string; milestone: string; dueDate: string }>;
  expenseReview: { monthToDate: number; action: string };
  operationalTasks: string[];
  weeklyGoal: string;
  dataQuality?: string;
}

export async function fetchStrategicDashboard(businessId: string): Promise<ApiResult<StrategicDashboard>> {
  return apiGetSimple<StrategicDashboard>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/dashboard`);
}

export async function fetchRevenueForecast(businessId: string, days?: number): Promise<ApiResult<RevenueForecast>> {
  const qs = days ? `?days=${days}` : '';
  return apiGetSimple<RevenueForecast>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/revenue-forecast${qs}`);
}

export async function fetchProfitabilityAnalysis(businessId: string): Promise<ApiResult<ProfitabilityAnalysis>> {
  return apiGetSimple<ProfitabilityAnalysis>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/profitability`);
}

export async function fetchPricingAdvisor(businessId: string): Promise<ApiResult<PricingAdvisorResult>> {
  return apiGetSimple<PricingAdvisorResult>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/pricing-advisor`);
}

export async function fetchSeasonalPatterns(businessId: string): Promise<ApiResult<SeasonalPatterns>> {
  return apiGetSimple<SeasonalPatterns>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/seasonal-patterns`);
}

export async function fetchOpportunityScan(businessId: string): Promise<ApiResult<OpportunityScan>> {
  return apiGetSimple<OpportunityScan>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/opportunities`);
}

export async function fetchRiskScan(businessId: string): Promise<ApiResult<RiskScan>> {
  return apiGetSimple<RiskScan>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/risks`);
}

export async function fetchWeeklyPlan(businessId: string): Promise<ApiResult<WeeklyPlan>> {
  return apiGetSimple<WeeklyPlan>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/weekly-plan`);
}

export interface StrategicAction {
  type: string;
  title: string;
  description: string;
  priority: 'high' | 'medium' | 'low';
  category: 'revenue' | 'risk' | 'opportunity' | 'operational';
  estimatedValue?: number;
}

export interface ControlTowerPriority {
  id: string;
  type: 'risk' | 'approval' | 'action' | 'opportunity';
  severity: 'critical' | 'warning' | 'info' | 'opportunity';
  title: string;
  description: string;
  module: string;
  urgency: number;
  actionLabel?: string;
  actionRoute?: string;
}

export interface ControlTowerModules {
  contacts: { total: number; byStatus: Record<string, number>; recentCount: number; staleLeadCount: number };
  revenue: { totalCollected: number; outstandingAmount: number; outstandingCount: number; overdueCount: number; overdueAmount: number; monthlyRevenue: number; averageInvoiceValue: number };
  bookings: { upcomingCount: number; completedThisMonth: number; cancelledThisMonth: number; utilizationRate: number };
  expenses: { totalThisMonth: number; topCategories: Array<{ name: string; amount: number }>; budgetUtilization: number };
  projects: { activeCount: number; overdueTaskCount: number; completionRate: number };
  content: { draftPostCount: number; scheduledPostCount: number; draftCampaignCount: number };
  automations: { activeCount: number; disabledCount: number; totalRuns: number };
  storefront: { activeProductCount: number; averagePrice: number };
}

export interface ControlTowerRiskAlert {
  id: string;
  domain: 'cash_flow' | 'churn' | 'overdue' | 'capacity' | 'storefront' | 'delivery';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  module: string;
  actionLabel?: string;
  actionRoute?: string;
}

export interface ControlTowerData {
  snapshot: {
    business: { name: string; industry: string | null; archetype: string | null; currency: string };
    momentumScore: number;
    healthIndicators: Array<{ area: string; status: 'good' | 'warning' | 'critical'; detail: string }>;
  };
  dashboard: StrategicDashboard;
  priorities: ControlTowerPriority[];
  risks: ControlTowerRiskAlert[];
  pendingApprovals: number;
  modules: ControlTowerModules;
}

export async function fetchControlTower(businessId: string): Promise<ApiResult<ControlTowerData>> {
  return apiGetSimple<ControlTowerData>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/control-tower`);
}

export async function fetchStrategicActions(businessId: string): Promise<ApiResult<{ actions: StrategicAction[] }>> {
  return apiGetSimple<{ actions: StrategicAction[] }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/strategic/actions`);
}

// ---
// AI USAGE & BILLING
// ---
export interface AiUsageSummary {
  currentPlan: string;
  creditsUsed: number;
  creditsLimit: number;
  creditsRemaining: number;
  isUnlimited: boolean;
  overageCredits: number;
  overageCost: number;
  overageCurrency: string;
  totalEstimatedCost: number;
  periodStart: string;
  periodEnd: string;
  byFeature: Array<{ feature: string; credits: number; calls: number; cost: number }>;
}

export interface AiCreditsInfo {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  isUnlimited: boolean;
}

export interface AiBillingSummary {
  subscription: { plan: string; status: string; monthlyCost: number; currency: string; periodEnd: string | null };
  aiUsage: { creditsUsed: number; creditsLimit: number; isUnlimited: boolean; overageCredits: number; overageCost: number; estimatedApiCost: number };
  totalMonthlyCost: number;
  currency: string;
  breakdown: Array<{ item: string; amount: number }>;
}

export interface AiUsageHistoryResponse {
  logs: Array<{ id: string; feature: string; model: string; promptTokens: number; completionTokens: number; totalTokens: number; estimatedCost: number; creditsUsed: number; createdAt: string }>;
  total: number;
  limit: number;
  offset: number;
}

export async function fetchAiUsageSummary(businessId: string): Promise<ApiResult<AiUsageSummary>> {
  return apiGetSimple<AiUsageSummary>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/usage`);
}

export async function fetchAiCredits(businessId: string): Promise<ApiResult<AiCreditsInfo>> {
  return apiGetSimple<AiCreditsInfo>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/credits`);
}

export async function fetchAiBilling(businessId: string): Promise<ApiResult<AiBillingSummary>> {
  return apiGetSimple<AiBillingSummary>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/billing`);
}

export async function fetchAiUsageHistory(businessId: string, limit = 50, offset = 0): Promise<ApiResult<AiUsageHistoryResponse>> {
  return apiGetSimple<AiUsageHistoryResponse>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/usage/history?limit=${limit}&offset=${offset}`);
}

// ---
// REPORTS
// ---
export interface ReportMetrics {
  period: { start: string; end: string };
  currency: string;
  revenue: {
    total: number;
    invoiceCount: number;
    averageInvoice: number;
    byStatus: Record<string, { count: number; total: number }>;
    outstanding: number;
    outstandingCount: number;
    overdueCount: number;
    topClients: Array<{ name: string; total: number }>;
  };
  expenses: {
    total: number;
    count: number;
    averageExpense: number;
    byCategory: Array<{ category: string; total: number; count: number }>;
    topVendors: Array<{ vendor: string; total: number }>;
  };
  profitability: {
    netProfit: number;
    profitMargin: number;
    revenueToExpenseRatio: number | null;
  };
  clients: {
    totalContacts: number;
    byStatus: Array<{ status: string; count: number }>;
  };
  bookings: {
    total: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    pending: number;
    completionRate: number;
  };
  products: { total: number };
  business: { name: string; industry: string | null; archetype: string | null; revenueModel: string | null };
}

export interface ReportComparison {
  period: { start: string; end: string };
  revenue: { total: number; invoiceCount: number; changePct: number };
  expenses: { total: number; count: number; changePct: number };
  profitability: { netProfit: number; profitMargin: number; changePct: number };
  bookings: { total: number; changePct: number };
  clients: { totalContacts: number; newContacts: number; changePct: number };
}

export interface BookingTimeSeriesPoint {
  date: string;
  completed: number;
  missed: number;
  total: number;
}

export interface ReportModuleData {
  totalBookings?: number;
  completedBookings?: number;
  cancelledBookings?: number;
  noShowRate?: number;
  avgBookingValue?: number;
  utilizationRate?: number;
  bookingTimeSeries?: BookingTimeSeriesPoint[];
  prevBookingTimeSeries?: BookingTimeSeriesPoint[];
  topServices?: Array<{ name: string; count: number; revenue: number }>;
  topStaff?: Array<{ name: string; bookings: number; completionRate: number }>;
  campaignsSent?: number;
  avgOpenRate?: number;
  totalClicks?: number;
  formSubmissions?: number;
  topCampaigns?: Array<{ name: string; openRate: number; clickRate: number; sent: number }>;
  leadSources?: Array<{ name: string; count: number; conversionRate: number }>;
  [key: string]: unknown;
}

export interface GeneratedReport {
  type: string;
  generatedAt: string;
  metrics: ReportMetrics;
  aiNarrative: string;
  comparison?: ReportComparison | null;
  data?: ReportModuleData;
  narrative?: string;
}

export async function fetchReport(businessId: string, type = 'executive', startDate?: string, endDate?: string, compare?: boolean): Promise<ApiResult<GeneratedReport>> {
  const params = new URLSearchParams({ type });
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (compare) params.set('compare', 'true');
  return apiGetSimple<GeneratedReport>(`/businesses/${encodeURIComponent(businessId)}/reports/generate?${params.toString()}`);
}

// FIN4 — Ledger-derived report endpoints. Every figure traces back to a
// LedgerEntry, so PnL/Cashflow/Balance Sheet/AR/AP/Tax always agree.
export type LedgerReportBasis = 'cash' | 'accrual';

export interface LedgerPnlAccountLine { accountId: string; systemKey: string | null; name: string; amount: number; }

export interface LedgerPnlGroup { total: number; accounts: LedgerPnlAccountLine[]; }

export interface LedgerPnlReport {
  basis: LedgerReportBasis;
  currency: string;
  period: { from: string; to: string };
  revenue: LedgerPnlGroup;
  discounts: LedgerPnlGroup;
  cogs: LedgerPnlGroup;
  grossProfit: number;
  operatingExpenses: LedgerPnlGroup;
  netProfit: number;
}

export interface LedgerCashflowReport {
  basis: LedgerReportBasis;
  currency: string;
  period: { from: string; to: string };
  cashIn: number;
  cashOut: number;
  netMovement: number;
  byAccount: Array<{ accountId: string; systemKey: string | null; name: string; inflow: number; outflow: number; net: number }>;
  accrualAdjustments: {
    netIncome: number;
    arChange: number;
    apChange: number;
    taxPayableChange: number;
    cashFromOperations: number;
  };
  upcomingReceivables: { total: number; count: number };
  upcomingPayables: { total: number; count: number };
}

export interface LedgerDimensionRow { key: string; label: string; total: number; count: number }

export type RevenueDimension = 'customer' | 'product' | 'service' | 'source';

export type ExpenseDimension = 'vendor' | 'category' | 'project';

export interface LedgerBalanceSheet {
  asOf: string;
  currency: string;
  assets: { total: number; lines: LedgerPnlAccountLine[]; cashAndBank: number; accountsReceivable: number; inventory: number };
  liabilities: { total: number; lines: LedgerPnlAccountLine[]; accountsPayable: number; taxPayable: number; loans: number };
  equity: { total: number; lines: LedgerPnlAccountLine[]; ownerEquity: number; retainedEarnings: number };
  netEquityFromIncome: number;
  identityHolds: boolean;
  identityDelta: number;
}

export interface LedgerTaxSummary {
  currency: string;
  period: { from: string; to: string };
  taxableSales: number;
  taxCollected: number;
  taxPaidOnPurchases: number;
  estimatedDue: number;
  invoiceTaxes: { taxAmount: number; subtotal: number; ledgerToInvoiceDelta: number };
  liabilities: Array<{ id: string; type: string; periodStart: string; periodEnd: string; taxableSales: number; taxCollected: number; taxPaid: number; amountDue: number; status: string }>;
}

export interface LedgerArAging {
  asOf: string;
  currency: string;
  totalOutstanding: number;
  totalOverdue: number;
  ledgerArBalance?: number;
  customers: Array<{ contactId: string | null; contactName: string | null; total: number; current: number; d1to30: number; d31to60: number; d61to90: number; d90plus: number }>;
}

export interface LedgerApAging {
  asOf: string;
  currency: string;
  total: number;
  count: number;
  vendors: Array<{ key: string; label: string; total: number; current: number; d1to30: number; d31to60: number; d61to90: number; d90plus: number }>;
}

const range = (startDate?: string, endDate?: string, basis?: LedgerReportBasis) => {
  const p = new URLSearchParams();
  if (startDate) p.set('startDate', startDate);
  if (endDate) p.set('endDate', endDate);
  if (basis) p.set('basis', basis);
  return p.toString();
};

export async function fetchLedgerPnl(businessId: string, startDate?: string, endDate?: string, basis: LedgerReportBasis = 'accrual') {
  return apiGetSimple<LedgerPnlReport>(`/businesses/${encodeURIComponent(businessId)}/reports/pnl?${range(startDate, endDate, basis)}`);
}

export async function fetchLedgerCashflow(businessId: string, startDate?: string, endDate?: string, basis: LedgerReportBasis = 'accrual') {
  return apiGetSimple<LedgerCashflowReport>(`/businesses/${encodeURIComponent(businessId)}/reports/cashflow?${range(startDate, endDate, basis)}`);
}

export async function fetchLedgerBalanceSheet(businessId: string, asOf?: string) {
  const p = new URLSearchParams();
  if (asOf) p.set('asOf', asOf);
  return apiGetSimple<LedgerBalanceSheet>(`/businesses/${encodeURIComponent(businessId)}/reports/balance-sheet?${p.toString()}`);
}

export async function fetchLedgerTaxSummary(businessId: string, startDate?: string, endDate?: string) {
  return apiGetSimple<LedgerTaxSummary>(`/businesses/${encodeURIComponent(businessId)}/reports/tax-summary?${range(startDate, endDate)}`);
}

export async function fetchLedgerArAging(businessId: string, asOf?: string) {
  const p = new URLSearchParams();
  if (asOf) p.set('asOf', asOf);
  return apiGetSimple<LedgerArAging>(`/businesses/${encodeURIComponent(businessId)}/reports/ar-aging?${p.toString()}`);
}

export async function fetchLedgerApAging(businessId: string, asOf?: string) {
  const p = new URLSearchParams();
  if (asOf) p.set('asOf', asOf);
  return apiGetSimple<LedgerApAging>(`/businesses/${encodeURIComponent(businessId)}/reports/ap-aging?${p.toString()}`);
}

export async function fetchLedgerRevenueBy(businessId: string, dimension: RevenueDimension, startDate?: string, endDate?: string) {
  const p = new URLSearchParams({ dimension });
  if (startDate) p.set('startDate', startDate);
  if (endDate) p.set('endDate', endDate);
  return apiGetSimple<{ dimension: RevenueDimension; rows: LedgerDimensionRow[] }>(`/businesses/${encodeURIComponent(businessId)}/reports/revenue-by?${p.toString()}`);
}

export async function fetchLedgerExpenseBy(businessId: string, dimension: ExpenseDimension, startDate?: string, endDate?: string) {
  const p = new URLSearchParams({ dimension });
  if (startDate) p.set('startDate', startDate);
  if (endDate) p.set('endDate', endDate);
  return apiGetSimple<{ dimension: ExpenseDimension; rows: LedgerDimensionRow[] }>(`/businesses/${encodeURIComponent(businessId)}/reports/expense-by?${p.toString()}`);
}

export function ledgerReportExportUrl(
  businessId: string,
  report: 'pnl' | 'cashflow' | 'balance-sheet' | 'tax-summary' | 'ar-aging' | 'ap-aging',
  format: 'csv' | 'pdf',
  params: { startDate?: string; endDate?: string; asOf?: string; basis?: LedgerReportBasis } = {},
) {
  const p = new URLSearchParams({ format });
  if (params.startDate) p.set('startDate', params.startDate);
  if (params.endDate) p.set('endDate', params.endDate);
  if (params.asOf) p.set('asOf', params.asOf);
  if (params.basis) p.set('basis', params.basis);
  return `${API_BASE}/businesses/${encodeURIComponent(businessId)}/reports/${report}?${p.toString()}`;
}
