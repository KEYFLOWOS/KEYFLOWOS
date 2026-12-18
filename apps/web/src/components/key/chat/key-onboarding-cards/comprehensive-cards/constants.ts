import type { OnboardingCardData, OnboardingStep } from "../../types";

export interface ComprehensiveCardProps {
  card: OnboardingCardData;
  onAdvance?: (step: OnboardingStep) => void;
}

export const COUNTRIES = ["Trinidad & Tobago", "Jamaica", "Barbados", "Guyana", "Other Caribbean", "United States", "Canada", "United Kingdom", "Other"];
export const CURRENCIES = ["TTD", "USD", "EUR", "GBP", "JMD", "BBD", "GYD"];
export const ARCHETYPES = ["Maker", "Service Provider", "Retailer", "Consultant", "Creator", "Platform", "Agency", "Freelancer", "Other"];
export const REVENUE_MODELS = ["Product sales", "Service fees", "Subscription", "Marketplace", "Licensing", "Advertising", "Hybrid"];
export const DELIVERY_MODES = ["In-person", "Online / Digital", "Delivery", "Hybrid"];
export const SERVICE_AREAS = ["Local", "National", "Regional", "Global"];
export const TEAM_SIZES = ["Solo", "2-5", "6-10", "11-50", "50+"];
export const ENTITY_TYPES = ["sole-proprietorship", "partnership", "limited-liability-company", "corporation", "cooperative", "non-profit"];
export const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH"];
export const COMPLIANCE_STATUSES = ["NOT_STARTED", "IN_PROGRESS", "DONE", "NOT_APPLICABLE"];
export const PAYMENT_METHODS = ["Cash", "Bank transfer", "Card", "PayPal", "Stripe", "Other"];

export function isCardLoading(_card: OnboardingCardData, field: string) {
  return Boolean((_card.data?.loading as Record<string, boolean> | undefined)?.[field]);
}
