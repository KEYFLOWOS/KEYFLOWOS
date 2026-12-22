/**
 * Hexagonal Architecture Port for Business Executive Intelligence (Wave 11B).
 *
 * Allows `business-genome/document-pack` to request an executive brief without
 * importing `IntelligenceModule` or `BusinessIntelligenceService` directly —
 * eliminating the bidirectional `business-genome <-> intelligence` cycle.
 */

import type { BusinessExecutiveBrief } from '../intelligence/business-intelligence.types';

export const BUSINESS_INTELLIGENCE_PORT = Symbol.for('KEYFLOWOS.PORT.BUSINESS_INTELLIGENCE');

export interface BusinessIntelligenceReaderContext {
  id?: string;
  role?: string;
}

export interface BusinessIntelligencePort {
  generateExecutiveBrief(
    businessId: string,
    reader?: BusinessIntelligenceReaderContext | null,
  ): Promise<BusinessExecutiveBrief>;
}
