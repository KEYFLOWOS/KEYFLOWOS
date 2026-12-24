// ---------------------------------------------------------------------------
// Phase 13 — Finance Genome
// ---------------------------------------------------------------------------

export type GenomeFinancialMetricType =
  | 'REVENUE'
  | 'GROSS_PROFIT'
  | 'NET_PROFIT'
  | 'CASH_ON_HAND'
  | 'MONTHLY_EXPENSE'
  | 'PAYROLL_COST'
  | 'MARKETING_SPEND'
  | 'CUSTOMER_ACQUISITION_COST'
  | 'AVERAGE_ORDER_VALUE'
  | 'LIFETIME_VALUE'
  | 'GROSS_MARGIN_PERCENT'
  | 'NET_MARGIN_PERCENT'
  | 'RUNWAY_MONTHS'
  | 'ACCOUNTS_RECEIVABLE'
  | 'ACCOUNTS_PAYABLE'
  | 'TAX_RESERVE'
  | 'REFUND_RATE'
  | 'DEBT_PAYMENT'
  | 'OWNER_DRAW'
  | 'INVENTORY_VALUE';


export type GenomeFinanceRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';


export interface GenomeFinancialMetricData {
  id: string;
  businessId: string;
  metricType: GenomeFinancialMetricType | string;
  period?: string | null;
  value: number;
  currency: string;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  confidence: number;
  notes?: string | null;
  occurredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface GenomeFinanceWarning {
  code: string;
  message: string;
  severity: GenomeFinanceRiskLevel;
}


export interface GenomeFinanceRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}


export interface GenomeFinanceSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;
  currency: string;

  revenue?: number | null;
  grossProfit?: number | null;
  netProfit?: number | null;
  monthlyExpenses?: number | null;
  cashOnHand?: number | null;
  accountsReceivable?: number | null;
  accountsPayable?: number | null;
  taxReserve?: number | null;

  grossMarginPercent?: number | null;
  netMarginPercent?: number | null;
  runwayMonths?: number | null;
  averageTicket?: number | null;

  healthScore: number;
  cashFlowRisk: GenomeFinanceRiskLevel;
  marginRisk: GenomeFinanceRiskLevel;
  pricingRisk: GenomeFinanceRiskLevel;
  taxRisk: GenomeFinanceRiskLevel;
  overallRisk: GenomeFinanceRiskLevel;

  missingInputs: string[];
  warnings: GenomeFinanceWarning[];
  recommendations: GenomeFinanceRecommendation[];

  computedAt: string;
}


export interface UpsertGenomeFinancialMetricInput {
  businessId: string;
  metricType: GenomeFinancialMetricType | string;
  period?: string | null;
  value: number;
  currency?: string;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  confidence?: number;
  notes?: string | null;
  occurredAt?: string | null;
}


export interface ListGenomeFinancialMetricsQuery {
  metricType?: string;
  period?: string;
  currency?: string;
  minConfidence?: number;
  limit?: number;
}


export interface ListGenomeFinanceSnapshotsQuery {
  period?: string;
  riskLevel?: string;
  limit?: number;
}


// ---------------------------------------------------------------------------
// Phase 14 — Customer / Sales / Revenue Genome
// ---------------------------------------------------------------------------

export type GenomeCustomerSalesRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';


export type GenomeCustomerSegmentType =
  | 'HIGH_VALUE'
  | 'LOW_MARGIN'
  | 'NEW'
  | 'AT_RISK'
  | 'LOYAL'
  | 'CHURNED'
  | 'PROSPECT'
  | 'CUSTOM';


export interface GenomeCustomerSegmentData {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  segmentType: GenomeCustomerSegmentType | string;
  estimatedSize?: number | null;
  averageRevenue?: number | null;
  averageCost?: number | null;
  lifetimeValue?: number | null;
  acquisitionCost?: number | null;
  churnRate?: number | null;
  conversionRate?: number | null;
  channel?: string | null;
  tags: string[];
  confidence: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  createdAt: string;
  updatedAt: string;
}


export type GenomeSalesMotionType =
  | 'INBOUND'
  | 'OUTBOUND'
  | 'REFERRAL'
  | 'PARTNERSHIP'
  | 'SELF_SERVICE'
  | 'EVENT'
  | 'CUSTOM';


export type GenomeSalesMotionStage =
  | 'AWARENESS'
  | 'INTEREST'
  | 'CONSIDERATION'
  | 'INTENT'
  | 'PURCHASE'
  | 'RETENTION'
  | 'ADVOCACY';


export interface GenomeSalesMotionData {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  motionType: GenomeSalesMotionType | string;
  stage?: GenomeSalesMotionStage | string | null;
  conversionRate?: number | null;
  averageDealSize?: number | null;
  cycleDays?: number | null;
  volume?: number | null;
  channel?: string | null;
  revenueContribution?: number | null;
  costPerLead?: number | null;
  isActive: boolean;
  confidence: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface GenomeCustomerSalesWarning {
  code: string;
  message: string;
  severity: GenomeCustomerSalesRiskLevel;
}


export interface GenomeCustomerSalesRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}


export interface GenomeCustomerSalesSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;
  currency: string;

  totalCustomers?: number | null;
  activeCustomers?: number | null;
  newCustomers?: number | null;
  churnedCustomers?: number | null;
  retentionRate?: number | null;
  conversionRate?: number | null;
  averageRevenuePerCustomer?: number | null;
  lifetimeValue?: number | null;
  customerAcquisitionCost?: number | null;
  ltvCacRatio?: number | null;

  revenueQualityScore: number;
  revenueConcentrationRisk: GenomeCustomerSalesRiskLevel;
  cacRisk: GenomeCustomerSalesRiskLevel;
  ltvRisk: GenomeCustomerSalesRiskLevel;
  churnRisk: GenomeCustomerSalesRiskLevel;
  conversionRisk: GenomeCustomerSalesRiskLevel;
  overallRisk: GenomeCustomerSalesRiskLevel;

  missingInputs: string[];
  warnings: GenomeCustomerSalesWarning[];
  recommendations: GenomeCustomerSalesRecommendation[];

  computedAt: string;
}


export interface UpsertGenomeCustomerSegmentInput {
  businessId: string;
  name: string;
  description?: string | null;
  segmentType: GenomeCustomerSegmentType | string;
  estimatedSize?: number | null;
  averageRevenue?: number | null;
  averageCost?: number | null;
  lifetimeValue?: number | null;
  acquisitionCost?: number | null;
  churnRate?: number | null;
  conversionRate?: number | null;
  channel?: string | null;
  tags?: string[];
  confidence?: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
}


export interface UpsertGenomeSalesMotionInput {
  businessId: string;
  name: string;
  description?: string | null;
  motionType: GenomeSalesMotionType | string;
  stage?: GenomeSalesMotionStage | string | null;
  conversionRate?: number | null;
  averageDealSize?: number | null;
  cycleDays?: number | null;
  volume?: number | null;
  channel?: string | null;
  revenueContribution?: number | null;
  costPerLead?: number | null;
  isActive?: boolean;
  confidence?: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
}


export interface ListGenomeCustomerSegmentsQuery {
  segmentType?: string;
  channel?: string;
  minConfidence?: number;
  limit?: number;
}


export interface ListGenomeSalesMotionsQuery {
  motionType?: string;
  stage?: string;
  channel?: string;
  isActive?: boolean;
  minConfidence?: number;
  limit?: number;
}


export interface ListGenomeCustomerSalesSnapshotsQuery {
  period?: string;
  riskLevel?: string;
  limit?: number;
}
