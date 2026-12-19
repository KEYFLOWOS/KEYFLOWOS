import { z } from "zod";
import { getAuthHeaders, API_BASE } from "../api";
import { selectedBusinessId, apiPost, type ApiResult, apiGet, fetchWithAuthRetry } from "./transport";
import type { Product } from "./core-schemas";

export type AiContactSummary = {
  summary: string;
  sentiment: 'positive' | 'neutral' | 'negative' | 'at_risk';
  keyInsights: string[];
  recommendedAction: string;
  relationshipHealth: 'strong' | 'good' | 'neutral' | 'weak' | 'critical';
  revenueImpact: 'high' | 'medium' | 'low';
  creditsUsed: number;
};

export type AiLeadScore = {
  score: number;
  label: 'Hot' | 'Warm' | 'Neutral' | 'Cool' | 'Cold';
  reasoning: string;
  factors: Array<{ name: string; impact: 'positive' | 'neutral' | 'negative'; detail: string }>;
  recommendation: string;
  creditsUsed: number;
};

export type AiNoteAnalysis = {
  sentiment: 'positive' | 'neutral' | 'negative' | 'urgent';
  sentimentConfidence: number;
  actionItems: Array<{ title: string; priority: string; dueInDays: number }>;
  suggestedTags: string[];
  riskFlags: string[];
  keyEntities: string[];
  summary: string;
  creditsUsed: number;
};

export type AiChurnRisk = {
  atRisk: Array<{
    contactId: string;
    contactName: string;
    churnProbability: number;
    riskLevel: 'critical' | 'high' | 'medium';
    reasons: string[];
    recommendedAction: string;
    estimatedRevenueLoss: number;
  }>;
  summary: string;
  creditsUsed: number;
};

export type AiSearchResult = {
  contacts: Array<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
    status: string;
    companyName: string | null;
    leadScore: number | null;
    tags: string[];
    lastInteractionAt: string | null;
    createdAt: string;
  }>;

  filters: Record<string, unknown>;
  interpretation: string;
  confidence: number;
  totalResults: number;
  creditsUsed: number;
};

export async function aiContactSummary(contactId: string, businessId?: string): Promise<ApiResult<AiContactSummary>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiContactSummary>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-summary`,
    body: {},
  });
}

export async function aiLeadScore(contactId: string, businessId?: string): Promise<ApiResult<AiLeadScore>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiLeadScore>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-score`,
    body: {},
  });
}

export type AiTagSuggestion = {
  tag: string;
  confidence: number;
  reasoning: string;
};

export type AiTagSuggestionsResult = {
  suggestedTags: AiTagSuggestion[];
  currentTags: string[];
  creditsUsed: number;
};

export async function aiSuggestTags(contactId: string, businessId?: string): Promise<ApiResult<AiTagSuggestionsResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiTagSuggestionsResult>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-tags`,
    body: {},
  });
}

export async function aiNoteAnalysis(contactId: string, noteBody: string, noteId?: string, businessId?: string): Promise<ApiResult<AiNoteAnalysis>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiNoteAnalysis>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-note-analysis`,
    body: { noteBody, noteId },
  });
}

export async function aiChurnDetection(businessId?: string): Promise<ApiResult<AiChurnRisk>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<AiChurnRisk>(
    `/crm/businesses/${encodeURIComponent(bid)}/ai-churn-risk`,
    z.any(),
  );
}

export async function aiNaturalLanguageSearch(query: string, businessId?: string): Promise<ApiResult<AiSearchResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiSearchResult>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/ai-search`,
    body: { query },
  });
}

export type AiPrepBrief = {
  keyInfo: {
    summary: string;
    relationshipHealth: string;
    sentiment: string;
    lastContactSummary: string;
  };
  openItems: Array<{
    type: string;
    title: string;
    urgency: string;
    detail: string;
  }>;
  suggestedTopics: Array<{
    topic: string;
    reason: string;
    approach: string;
  }>;
  relationshipSignals: {
    positive: string[];
    concerns: string[];
    opportunities: string[];
  };
  icebreakers: string[];
  thingsToAvoid: string[];
  talkingPoints: string[];
  creditsUsed: number;
};

export async function aiPrepBrief(contactId: string, businessId?: string): Promise<ApiResult<AiPrepBrief>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiPrepBrief>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-prep-brief`,
    body: {},
  });
}

export type AiCommandResult = {
  isAction: boolean;
  action: string;
  contactId: string | null;
  contactName: string | null;

  params: Record<string, unknown>;
  confirmation: string;
  confidence: number;
  creditsUsed: number;
};

export async function aiInterpretCommand(command: string, businessId?: string): Promise<ApiResult<AiCommandResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiCommandResult>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/ai-command`,
    body: { command },
  });
}

export type AiExecuteResult = {
  success: boolean;
  message: string;

  data: Record<string, unknown> | null;
};

export async function aiExecuteCommand(
  action: string,

  params?: Record<string, unknown>,
  contactId?: string,
  businessId?: string,
): Promise<ApiResult<AiExecuteResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiExecuteResult>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/ai-execute`,
    body: { action, contactId, params },
  });
}

export type AiDataQualityResult = {
  totalContacts: number;
  contactsWithIssues: number;
  averageCompleteness: number;
  topIssues: Array<{ contactId: string; contactName: string; missingFields: string[]; completeness: number }>;
  fieldBreakdown: Array<{ field: string; missing: number; percentage: number }>;
};

export async function aiDataQualityScan(businessId?: string): Promise<ApiResult<AiDataQualityResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<AiDataQualityResult>(
    `/crm/businesses/${encodeURIComponent(bid)}/ai-data-quality`,
  );
}

export type AiDuplicatesResult = {
  totalContacts: number;
  duplicateClusters: Array<{
    contacts: Array<{ id: string; name: string; email: string | null; phone: string | null }>;
    reason: string;
    confidence: number;
  }>;
  estimatedDuplicates: number;
};

export async function aiFindDuplicates(businessId?: string): Promise<ApiResult<AiDuplicatesResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<AiDuplicatesResult>(
    `/crm/businesses/${encodeURIComponent(bid)}/ai-duplicates`,
  );
}

export type AiReengagementResult = {
  totalStale: number;
  suggestions: Array<{
    contactId: string;
    contactName: string;
    email: string | null;
    status: string;
    daysSinceLastInteraction: number | null;
    leadScore: number | null;
    recommendedAction: string;
    urgency: 'high' | 'medium' | 'low';
    suggestedSequence: string | null;
  }>;
  availableSequences: Array<{ id: string; name: string }>;
};

export async function aiReengagementSuggestions(businessId?: string): Promise<ApiResult<AiReengagementResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<AiReengagementResult>(
    `/crm/businesses/${encodeURIComponent(bid)}/ai-reengagement`,
  );
}

export type AiRevenueOpportunitiesResult = {
  opportunities: Array<{
    contactId: string;
    contactName: string;
    company: string | null;
    status: string;
    totalRevenue: number;
    opportunityType: string;
    estimatedValue: number;
    leadScore: number | null;
  }>;
  totalEstimatedRevenue: number;
  contactsAnalyzed: number;
};

export async function aiRevenueOpportunities(businessId?: string): Promise<ApiResult<AiRevenueOpportunitiesResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<AiRevenueOpportunitiesResult>(
    `/crm/businesses/${encodeURIComponent(bid)}/ai-revenue-opportunities`,
  );
}

export type AiFollowUpDraftResult = {
  messages: Array<{
    tone: string;
    subject: string;
    body: string;
    channel: string;
  }>;
  context: string;
  bestTime: string;
  contactName: string;
  creditsUsed: number;
};

export async function aiFollowUpDraft(contactId: string, businessId?: string): Promise<ApiResult<AiFollowUpDraftResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiFollowUpDraftResult>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-follow-up-draft`,
    body: {},
  });
}

export type CommerceStats = {
  /** The business currency the figures below are in (the server answers it; other currencies are not in them). */
  currency: string;
  totalRevenue: number;
  outstandingAmount: number;
  overdueAmount: number;
  monthlyPaid: number;
  invoiceCount: number;
  quoteCount: number;
  productCount: number;
  activeProductCount: number;
  averageInvoiceValue: number;
  quoteConversionRate: number;
  invoiceStatusBreakdown: Record<string, { count: number; total: number }>;
  quoteStatusBreakdown: Record<string, number>;
  topProducts: { name: string; revenue: number; count: number }[];
  revenueByMonth: { month: string; revenue: number; invoiceCount: number }[];
};

export type CommerceHealthResponse = {
  status: string;
  db: boolean;
  cache: { hits: number; misses: number; hitRate: number; size: number };
  uptime: number;
  responseMs: number;
};

export type CommerceRevenueAnalysis = {
  summary: string;
  trends: { label: string; direction: string; detail: string; impact: string }[];
  topClients: { name: string; revenue: number; invoiceCount: number; trend: string }[];
  recommendations: { title: string; description: string; priority: string; estimatedImpact: string }[];
  healthScore: number;
  healthLabel: string;
};

export type CommerceCashFlowForecast = {
  summary: string;
  forecast: {
    thirtyDay?: { expected: number; optimistic: number; conservative: number };
    sixtyDay?: { expected: number; optimistic: number; conservative: number };
    ninetyDay?: { expected: number; optimistic: number; conservative: number };
  };
  risks: { description: string; severity: string; mitigation: string }[];
  opportunities: { description: string; estimatedValue: number; timeframe: string }[];
  collectionPriority: { invoiceRef: string; amount: number; daysPastDue: number; contactName: string; suggestedAction: string }[];
};

export type CommerceInvoiceReminder = {
  subject: string;
  message: string;
  tone: string;
  suggestedFollowUpDate?: string;
  alternativeMessages: { tone: string; message: string }[];
};

export type CommercePricingSuggestion = {
  currentPrice: number;
  suggestedPrice: number;
  priceRange?: { min: number; max: number };
  reasoning: string;
  factors: { factor: string; impact: string; detail: string }[];
  strategies: { name: string; description: string; expectedImpact: string }[];
  competitivePosition?: string;
};

export type CommerceCommandResult = {
  isAction: boolean;
  action: string | null;
  params: Record<string, unknown>;
  confirmation: string;
  confidence: number;
};

export type CommerceExecuteResult = {
  success: boolean;
  message?: string;
  error?: string;
  action?: string;
  params?: Record<string, unknown>;
  invoiceId?: string;
  productId?: string;
};

/**
 * `opts.onStatus` (FU-S3-02) is told the HTTP status of the answer, so the Sales figures can tell ModuleScopeGuard's
 * refusal (a 403) by its status, not only by its sentence; the result is unchanged.
 */
export async function fetchCommerceStats(
  businessId?: string,
  opts?: { onStatus?: (status: number) => void },
): Promise<ApiResult<CommerceStats>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<CommerceStats>(`/commerce/businesses/${encodeURIComponent(bid)}/stats`, undefined, undefined, opts);
}

export async function fetchCommerceHealth(): Promise<ApiResult<CommerceHealthResponse>> {
  return apiGet<CommerceHealthResponse>('/commerce/health');
}

export async function commerceAiAnalyze(businessId?: string): Promise<ApiResult<CommerceRevenueAnalysis>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceRevenueAnalysis>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-analyze`,
    body: {},
  });
}

export async function commerceAiInvoiceReminder(invoiceId: string, businessId?: string, tone?: string): Promise<ApiResult<CommerceInvoiceReminder>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceInvoiceReminder>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/invoices/${encodeURIComponent(invoiceId)}/ai-reminder`,
    body: tone ? { tone } : {},
  });
}

export async function commerceAiPricing(productId: string, businessId?: string): Promise<ApiResult<CommercePricingSuggestion>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommercePricingSuggestion>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/products/${encodeURIComponent(productId)}/ai-pricing`,
    body: {},
  });
}

export async function commerceAiCashFlow(businessId?: string): Promise<ApiResult<CommerceCashFlowForecast>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<CommerceCashFlowForecast>(`/commerce/businesses/${encodeURIComponent(bid)}/ai-cashflow`);
}

export async function commerceAiCommand(command: string, businessId?: string): Promise<ApiResult<CommerceCommandResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceCommandResult>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-command`,
    body: { command },
  });
}

export async function commerceAiExecute(action: string, params: Record<string, unknown> = {}, businessId?: string): Promise<ApiResult<CommerceExecuteResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceExecuteResult>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-execute`,
    body: { action, params },
  });
}

export type ExtractedProduct = {
  name?: string;
  description?: string;
  price?: number;
  currency?: string;
  category?: 'SERVICE' | 'PRODUCT' | 'PACKAGE';
  duration?: number;
  sku?: string;
};

export async function scanProductImage(imageFile: File, businessId?: string, currency?: string): Promise<ApiResult<{ extracted: ExtractedProduct[]; count: number }>> {
  const bid = businessId ?? selectedBusinessId();
  const formData = new FormData();
  formData.append('image', imageFile);
  if (currency) formData.append('currency', currency);
  try {
    const headers = getAuthHeaders();
    const res = await fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${encodeURIComponent(bid)}/products/import/scan`, {
      method: 'POST',
      headers,
      body: formData,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) {
      const message = (json as { message?: string } | null)?.message ?? res.statusText;
      return { data: null, error: message };
    }
    return { data: json, error: null };
  } catch (error: unknown) {
    return { data: null, error: error instanceof Error ? error.message : 'Network error' };
  }
}

export async function importProductsFile(file: File, businessId?: string): Promise<ApiResult<{ extracted: ExtractedProduct[]; count: number }>> {
  const bid = businessId ?? selectedBusinessId();
  const formData = new FormData();
  formData.append('file', file);
  try {
    const headers = getAuthHeaders();
    const res = await fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${encodeURIComponent(bid)}/products/import/file`, {
      method: 'POST',
      headers,
      body: formData,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) {
      const message = (json as { message?: string } | null)?.message ?? res.statusText;
      return { data: null, error: message };
    }
    return { data: json, error: null };
  } catch (error: unknown) {
    return { data: null, error: error instanceof Error ? error.message : 'Network error' };
  }
}

export async function confirmProductImport(products: Partial<ExtractedProduct>[], businessId?: string): Promise<ApiResult<{ created: Product[]; count: number }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ created: Product[]; count: number }>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/products/import/confirm`,
    body: { products },
  });
}

export type CommerceNlSearchResult = {
  type: string;

  filters: Record<string, unknown>;
  interpretation: string;
  confidence: number;
  results: Array<Record<string, unknown>>;
};

export type CommerceProductHealthResult = {
  healthScore: number;
  healthLabel: string;
  summary: { totalProducts: number; activeProducts: number; inactiveProducts: number; productsWithSales: number; productsWithoutSales: number };
  issues: Array<{
    productId: string;
    productName: string;
    severity: string;
    issue: string;
    suggestion: string;
  }>;
  issueCount: { high: number; medium: number; low: number };
};

export type CommerceClientIntelligenceResult = {
  contactId: string;
  contactName: string;
  reliabilityScore: number;
  reliabilityLabel: string;
  lifetimeValue: number;
  outstandingBalance: number;
  avgPaymentDelay: number;
  paymentDelayLabel: string;
  invoiceSummary: { total: number; paid: number; overdue: number; outstanding: number; void: number };
  quoteSummary: { total: number; accepted: number; conversionRate: number };
  avgMonthlyRevenue: number;
  monthsActive: number;
  recentInvoices: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    total: number;
    currency: string;
    createdAt: string;
    dueDate: string;
    paidAt: string | null;
  }>;
  totalPayments: number;
};

export type CommerceQuoteAnalysisResult = {
  conversionRate: number;
  rejectionRate: number;
  summary: { total: number; accepted: number; rejected: number; sent: number; draft: number; expired: number; converted: number };
  values: { avgAcceptedValue: number; avgRejectedValue: number; pipelineValue: number; totalWonValue: number; totalLostValue: number };
  suggestions: string[];
  recentQuotes: Array<{
    id: string;
    quoteNumber: string;
    status: string;
    total: number;
    currency: string;
    contactName: string;
    createdAt: string;
    expiryDate: string | null;
    converted: boolean;
  }>;
};

export async function commerceAiSearch(query: string, businessId?: string): Promise<ApiResult<CommerceNlSearchResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceNlSearchResult>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-search`,
    body: { query },
  });
}

export async function commerceAiProductHealth(businessId?: string): Promise<ApiResult<CommerceProductHealthResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceProductHealthResult>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-product-health`,
    body: {},
  });
}

export async function commerceAiClientIntelligence(contactId: string, businessId?: string): Promise<ApiResult<CommerceClientIntelligenceResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceClientIntelligenceResult>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-client-intelligence`,
    body: { contactId },
  });
}

export async function commerceAiQuoteAnalysis(businessId?: string): Promise<ApiResult<CommerceQuoteAnalysisResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceQuoteAnalysisResult>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-quote-analysis`,
    body: {},
  });
}

export type CommerceCollectionsScore = {
  scores: Array<{
    invoiceId: string;
    invoiceNumber: string;
    contactName: string;
    amount: number;
    daysOverdue: number;
    recoveryScore: number;
    recoveryLabel: string;
    optimalFollowUpDate?: string;
    recommendedChannel: string;
    recommendedTone: string;
    reasoning: string;
    nextAction: string;
  }>;
  summary: { totalOverdue: number; estimatedRecovery: number; highPriorityCount: number; averageRecoveryScore: number };
  strategy: string;
};

export type CommercePaymentPlan = {
  plans: Array<{
    name: string;
    installments: number;
    frequency: string;
    amounts: number[];
    totalAmount: number;
    startDate?: string;
    reasoning: string;
    riskLevel: string;
  }>;
  recommendation: string;
  customerProfile: { paymentReliability: string; averagePaymentDelay: number; totalRelationshipValue: number };
};

export type CommerceQuoteFollowUp = {
  quoteId: string;
  quoteNumber: string;
  closeProbability: number;
  closeProbabilityLabel: string;
  bestFollowUpTime?: string;
  followUpWindow: string;
  messagingApproach: {
    tone: string;
    keyPoints: string[];
    openingLine: string;
    closingLine: string;
  };
  competitiveFactors?: string[];
  objectionHandling?: Array<{ objection: string; response: string }>;
  dealAccelerators?: string[];
  reasoning: string;
};

export type CommerceChurnRisk = {
  alerts: Array<{
    contactId: string;
    contactName: string;
    riskLevel: string;
    riskScore: number;
    signals: string[];
    lastPaymentDate: string | null;
    monthlyRevenue: number;
    recommendedAction: string;
    urgency: string;
  }>;
  summary: { totalAtRisk: number; revenueAtRisk: number; criticalCount: number; highCount: number };
  retentionStrategies: string[];
};

export type CommerceRevenueJourney = {
  funnel: {
    totalContacts: number;
    contactsWithQuotes: number;
    quotesToInvoices: number;
    invoicesToPayments: number;
    contactToQuoteRate: number;
    quoteToInvoiceRate: number;
    invoiceToPaymentRate: number;
    overallConversionRate: number;
  };
  dropOffPoints: Array<{ stage: string; dropOffRate: number; estimatedLostRevenue: number; reason: string; improvement: string }>;
  topPaths: Array<{ path: string; count: number; avgValue: number; avgDuration: string }>;
  insights: string[];
  recommendations: Array<{ title: string; description: string; priority: string; estimatedImpact: string }>;
};

export async function commerceAiCollectionsScore(businessId?: string): Promise<ApiResult<CommerceCollectionsScore>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceCollectionsScore>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-collections-score`,
    body: {},
  });
}

export async function commerceAiPaymentPlan(invoiceId: string, businessId?: string): Promise<ApiResult<CommercePaymentPlan>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommercePaymentPlan>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/invoices/${encodeURIComponent(invoiceId)}/ai-payment-plan`,
    body: {},
  });
}

export async function commerceAiQuoteFollowUp(quoteId: string, businessId?: string): Promise<ApiResult<CommerceQuoteFollowUp>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceQuoteFollowUp>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/quotes/${encodeURIComponent(quoteId)}/ai-follow-up`,
    body: {},
  });
}

export async function commerceAiChurnRisk(businessId?: string): Promise<ApiResult<CommerceChurnRisk>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceChurnRisk>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-churn-risk`,
    body: {},
  });
}

export async function commerceAiRevenueJourney(businessId?: string): Promise<ApiResult<CommerceRevenueJourney>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<CommerceRevenueJourney>({
    path: `/commerce/businesses/${encodeURIComponent(bid)}/ai-revenue-journey`,
    body: {},
  });
}

export type BookingsAiSearchResult = {
  type: string;

  filters: Record<string, unknown>;
  interpretation: string;
  confidence: number;
  results: unknown[];
};

export type BookingsScheduleOptimizerResult = {
  summary: string;
  peakHours: { hour: number; bookings: number; label: string }[];
  peakDays: { day: string; bookings: number }[];
  gaps: { description: string; suggestion: string }[];
  recommendations: { title: string; description: string; impact: string; category: string }[];
  utilizationScore: number;
  utilizationLabel: string;
};

export type BookingsNoShowResult = {
  summary: string;
  overallCancellationRate: number;
  atRiskBookings: {
    bookingId: string;
    clientName: string;
    serviceName: string;
    scheduledTime: string;
    riskScore: number;
    riskLevel: string;
    reasons: string[];
    suggestedAction: string;
  }[];
  patterns: { pattern: string; impact: string }[];
  recommendations: { title: string; description: string; expectedImpact: string }[];
};

export type BookingsRevenueInsightsResult = {
  summary: string;
  totalRevenue: number;
  revenueGrowth: number;
  averageBookingValue: number;
  topServices: { name: string; revenue: number; bookings: number; revenuePerHour: number }[];
  topStaff: { name: string; revenue: number; bookings: number }[];
  peakHours: { hour: string; revenue: number }[];
  trends: { trend: string; direction: string; impact: string }[];
  recommendations: { title: string; description: string; expectedImpact: string; priority: string }[];
  revenueHealthScore: number;
  revenueHealthLabel: string;
};

export async function bookingsAiSearch(query: string, businessId?: string): Promise<ApiResult<BookingsAiSearchResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<BookingsAiSearchResult>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/ai-search`,
    body: { query },
  });
}

export async function bookingsAiScheduleOptimizer(businessId?: string): Promise<ApiResult<BookingsScheduleOptimizerResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<BookingsScheduleOptimizerResult>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/ai-schedule-optimizer`,
    body: {},
  });
}

export async function bookingsAiNoShowPredictor(businessId?: string): Promise<ApiResult<BookingsNoShowResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<BookingsNoShowResult>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/ai-no-show-predictor`,
    body: {},
  });
}

export async function bookingsAiRevenueInsights(businessId?: string): Promise<ApiResult<BookingsRevenueInsightsResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<BookingsRevenueInsightsResult>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/ai-revenue-insights`,
    body: {},
  });
}
