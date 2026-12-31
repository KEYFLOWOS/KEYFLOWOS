/**
 * Hexagonal Architecture Port for Document Intelligence (Dependency Inversion Principle).
 *
 * Allows domain modules (`expenses`, `contracts`, etc.) to invoke document extraction
 * without importing `AiModule` or `modules/ai/document-intelligence.service.ts` directly,
 * breaking bidirectional NestJS SCC cycles while preserving exact runtime behavior.
 */

export const DOCUMENT_INTELLIGENCE_PORT = Symbol.for('KEYFLOWOS.PORT.DOCUMENT_INTELLIGENCE');

export interface DocumentExtractionRequest {
  businessId: string;
  source: string;
  mimeType: string;
  url?: string;
  base64Content?: string;
  filename: string;
  externalId?: string;
  sourceConnector?: string;
  sourceId?: string;
}

export interface ExtractedInvoiceData {
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  lineItems: Array<{ description: string; quantity: number; unitPrice: number; total: number }>;
  subtotal: number;
  taxRate?: number;
  taxAmount?: number;
  total: number;
  currency: string;
  issueDate?: string;
  dueDate?: string;
  invoiceNumber?: string;
  notes?: string;
  confidence: number;
}

export interface ExtractedContactData {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  companyName?: string;
  address?: string;
  city?: string;
  country?: string;
  source?: string;
  confidence: number;
}

export interface ExtractedCreditNoteData {
  originalInvoiceNumber?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  amountPaid?: number;
  amountCredited?: number;
  totalOriginalAmount?: number;
  currency?: string;
  issueDate?: string;
  reason?: string;
  lineItems?: Array<{ description: string; quantity: number; unitPrice: number; total: number }>;
  confidence: number;
}

export interface ExtractedContractParty {
  role?: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
  contactId?: string;
}

export interface ExtractedContractCustomTerm {
  key: string;
  value: string;
  sourceText?: string;
  confidence?: number;
}

export interface ExtractedContractData {
  contractType?: string;
  parties?: ExtractedContractParty[];
  effectiveDate?: string;
  expiryDate?: string;
  renewalDate?: string;
  renewalType?: string;
  renewalNoticeDays?: number;
  contractValue?: number;
  currency?: string;
  termLength?: string;
  renewalClause?: string;
  terminationClause?: string;
  paymentTerms?: string;
  liabilityCap?: string;
  governingLaw?: string;
  jurisdiction?: string;
  keyClauses?: string[];
  customTerms?: ExtractedContractCustomTerm[];
  rawText?: string;
  confidence: number;
  sourceAssetId?: string;
  sourceDocumentInstanceId?: string;
  sourceDriveFileId?: string;
}

export interface DocumentExtractionResult {
  documentType: 'invoice' | 'receipt' | 'credit_note' | 'contact_card' | 'contract' | 'unknown';
  sourceId?: string;
  filename?: string;
  invoiceData?: ExtractedInvoiceData;
  creditNoteData?: ExtractedCreditNoteData;
  contactData?: ExtractedContactData;
  contractData?: ExtractedContractData;
  rawText?: string;
  confidence: number;
  suggestedActions: Array<{
    action: string;
    toolName?: string;
    description: string;
    payload: Record<string, any>;
  }>;
}

const FAILED_EXTRACTIONS = new WeakSet<object>();

export function markDocumentExtractionFailed(result: object): void {
  FAILED_EXTRACTIONS.add(result);
}

/** True when `result` is extractFromDocument's answer for a read that failed, not a document it classified. */
export function documentExtractionFailed(result: object): boolean {
  return FAILED_EXTRACTIONS.has(result);
}

/** The cause on a 4xx a service answers for a document the model could not read at all (see documentExtractionFailed). */
export class DocumentExtractionFailedError extends Error {
  constructor() {
    super('The document could not be read: the extraction failed');
    this.name = 'DocumentExtractionFailedError';
  }
}

export interface DocumentIntelligencePort {
  extractFromDocument(request: DocumentExtractionRequest): Promise<DocumentExtractionResult>;
}
