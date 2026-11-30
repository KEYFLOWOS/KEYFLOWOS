/**
 * ── S2-E1E2 Serialized Warranty & Chained Import SLA Types ─────────────
 * Engines 1 & 2 (Continental HVAC + Caribbean Hearing Solutions):
 * Chained Quote -> Downpayment -> 30d Import SLA -> Goods Receipt ->
 * Invoice -> Signed Delivery Note -> 2-Year Serialized Warranty
 * Certificate & Automated Aftercare Clock.
 * ───────────────────────────────────────────────────────────────────────
 */

export type ImportOrderStage =
  | 'ORDERED'
  | 'IN_TRANSIT'
  | 'CUSTOMS_CLEARED'
  | 'GOODS_RECEIVED'
  | 'INVOICED'
  | 'DELIVERED_SIGNED';

export type ImportSlaStatus = 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'CLEARED';

export type SerialAssetCategory =
  | 'HVAC_UNIT'
  | 'HEARING_AID'
  | 'MEDICAL_DEVICE'
  | 'EQUIPMENT';

export type HearingAidEarSide = 'LEFT' | 'RIGHT' | 'BILATERAL';

export type WarrantyStatus = 'ACTIVE' | 'CLAIM_OPEN' | 'VOIDED';

export type AftercareCheckupStatus = 'SCHEDULED' | 'COMPLETED';

export interface ImportOrderLineItem {
  sku: string;
  quantity: number;
  description: string;
}

export interface ImportSlaOrderRecord {
  id: string;
  businessId: string;
  importOrderRef: string;
  quoteId: string;
  downpaymentReceiptId: string;
  supplierName: string;
  orderedAt: string;
  slaTargetDays: number;
  stage: ImportOrderStage;
  items: ImportOrderLineItem[];
  goodsReceiptId: string | null;
  goodsReceivedAt: string | null;
  invoiceId: string | null;
  deliveryNoteId: string | null;
  customerSignedConfirmed: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface EvaluatedImportSlaOrder {
  order: ImportSlaOrderRecord;
  elapsedDays: number;
  remainingDays: number;
  slaStatus: ImportSlaStatus;
  metSla: boolean | null;
}

export interface ImportSlaBoardReport {
  businessId: string;
  evaluatedAt: string;
  summary: {
    totalOrders: number;
    onTrackCount: number;
    atRiskCount: number;
    breachedCount: number;
    clearedCount: number;
  };
  orders: EvaluatedImportSlaOrder[];
}

export interface AftercareCheckupItem {
  checkupId: string;
  label: string;
  dueAt: string;
  status: AftercareCheckupStatus;
  completedAt: string | null;
  completedBy: string | null;
  notes: string | null;
}

export interface WarrantyClaimEntry {
  claimId: string;
  issueDescription: string;
  filedAt: string;
  filedBy: string;
}

export interface SerializedWarrantyRecord {
  id: string;
  businessId: string;
  certificateNumber: string;
  serialNumber: string;
  assetCategory: SerialAssetCategory;
  earSide: HearingAidEarSide | null;
  modelName: string;
  customerName: string;
  customerId: string | null;
  importOrderId: string | null;
  quoteId: string | null;
  goodsReceiptId: string | null;
  invoiceId: string | null;
  deliveryNoteId: string;
  customerSignedConfirmed: true;
  commissionDate: string;
  warrantyMonths: number;
  warrantyExpiresAt: string;
  status: WarrantyStatus;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  claims: WarrantyClaimEntry[];
  aftercareSchedule: AftercareCheckupItem[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface AftercareDueQueueItem {
  warrantyId: string;
  certificateNumber: string;
  serialNumber: string;
  assetCategory: SerialAssetCategory;
  customerName: string;
  checkupId: string;
  label: string;
  dueAt: string;
  daysDelta: number;
  urgency: 'OVERDUE' | 'DUE_SOON';
}

export interface AftercareDueQueueReport {
  businessId: string;
  evaluatedAt: string;
  horizonDays: number;
  summary: {
    overdueCount: number;
    dueSoonCount: number;
    totalDue: number;
  };
  items: AftercareDueQueueItem[];
}

export interface SerialWarrantyStore {
  version: 1;
  importOrders: ImportSlaOrderRecord[];
  warranties: SerializedWarrantyRecord[];
}

export interface CreateImportSlaOrderInput {
  importOrderRef: string;
  quoteId: string;
  downpaymentReceiptId: string;
  supplierName: string;
  orderedAtIso: string;
  slaTargetDays?: number;
  items: ImportOrderLineItem[];
}

export interface AdvanceImportOrderStageInput {
  nextStage: ImportOrderStage;
  goodsReceiptId?: string;
  invoiceId?: string;
  deliveryNoteId?: string;
  customerSignedConfirmed?: boolean;
}

export interface RegisterSerializedWarrantyInput {
  serialNumber: string;
  assetCategory: SerialAssetCategory;
  earSide?: HearingAidEarSide;
  modelName: string;
  customerName: string;
  customerId?: string;
  importOrderId?: string;
  quoteId?: string;
  goodsReceiptId?: string;
  invoiceId?: string;
  deliveryNoteId: string;
  customerSignedConfirmed: boolean;
  commissionDateIso: string;
  warrantyMonths?: number;
}

export interface FileWarrantyClaimInput {
  issueDescription: string;
}
