"use client";

/**
 * KEY Comprehensive Onboarding Cards Barrel (DM-06B).
 *
 * Decomposed from a 1,098-line monolith into 3 bounded card modules + shared constants
 * (Parnas 1972; Evans 2003; Martin 2017 CCP). All 9 card exports remain 100% compatible.
 */
export {
  ProfileIdentityCard,
  OperatingModelCard,
  BrandGoalsCard,
  MarketStrategyCard,
} from "./comprehensive-cards/identity-and-strategy-cards";
export {
  FinancialsCard,
  OwnershipLegalCard,
  PaymentsStorefrontContactsCard,
} from "./comprehensive-cards/financials-and-legal-cards";
export {
  OperationsCard,
  RiskComplianceRoadmapCard,
} from "./comprehensive-cards/operations-and-risk-cards";
