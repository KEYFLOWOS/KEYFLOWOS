export const DUMMY_EMAIL_DOMAIN = "dummy.keyflow.local";

export type DummyPlanTier = "KEYFLOW" | "FLOW" | "FREE";
export type DummyStartMode = "fresh_onboarding" | "ready_workspace";
export type DummyArchetype =
  | "LOCAL_SERVICE"
  | "ECOMMERCE"
  | "AGENCY"
  | "DIGITAL_PRODUCT"
  | "CLINIC";

export interface DummyAccountRecord {
  userId: string;
  businessId: string;
  email: string;
  displayName: string;
  businessName: string;
  role: "USER";
  plan: DummyPlanTier;
  archetype: DummyArchetype;
  startMode: DummyStartMode;
  onboardingComplete: boolean;
  createdAt: string;
  recommendedPath: string;
}

export interface CreateDummyAccountInput {
  displayName?: string;
  businessName?: string;
  plan?: DummyPlanTier;
  archetype?: DummyArchetype;
  startMode?: DummyStartMode;
}

export const DUMMY_PLAN_OPTIONS: ReadonlyArray<{
  id: DummyPlanTier;
  label: string;
  summary: string;
}> = [
  {
    id: "KEYFLOW",
    label: "KEYFLOW Unlimited · $0",
    summary: "All user modules & unlimited quotas unlocked, zero admin rights",
  },
  {
    id: "FLOW",
    label: "FLOW Growth · $0",
    summary: "Mid-tier user limits unlocked, zero admin rights",
  },
  {
    id: "FREE",
    label: "FREE Starter · $0",
    summary: "Base free-tier experience & upgrade prompts, zero admin rights",
  },
];

export const DUMMY_ARCHETYPE_OPTIONS: ReadonlyArray<{
  id: DummyArchetype;
  label: string;
}> = [
  { id: "LOCAL_SERVICE", label: "Local Service" },
  { id: "ECOMMERCE", label: "Online Store" },
  { id: "AGENCY", label: "Agency / Studio" },
  { id: "DIGITAL_PRODUCT", label: "Digital Product" },
  { id: "CLINIC", label: "Clinic / Practice" },
];

export function sanitizeSlug(raw: string, fallback = "tester"): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  return cleaned || fallback;
}

export function buildDummyEmail(label: string, nonce: string): string {
  const slug = sanitizeSlug(label, "user");
  const cleanNonce = sanitizeSlug(nonce, "0001").slice(0, 8);
  return `dummy-${slug}-${cleanNonce}@${DUMMY_EMAIL_DOMAIN}`;
}

export function isSafeDummyEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized.startsWith("dummy-") &&
    normalized.endsWith(`@${DUMMY_EMAIL_DOMAIN}`) &&
    !normalized.includes("..") &&
    !normalized.includes(" ")
  );
}

/**
 * Triple fail-closed deletion guard.
 * Refuses to ever touch real users, admins, or untagged rows.
 */
export function isEligibleForDummyDelete(record: {
  email?: string | null;
  role?: string | null;
  metaData?: unknown;
}): boolean {
  if (!record.email || !isSafeDummyEmail(record.email)) return false;
  if (record.role !== "USER") return false;
  if (!record.metaData || typeof record.metaData !== "object" || Array.isArray(record.metaData)) {
    return false;
  }
  return (record.metaData as Record<string, unknown>).founderDummy === true;
}

export function normalizePlanTier(plan?: string): DummyPlanTier {
  if (plan === "FLOW" || plan === "FREE" || plan === "KEYFLOW") return plan;
  return "KEYFLOW";
}

export function normalizeArchetype(archetype?: string): DummyArchetype {
  if (
    archetype === "LOCAL_SERVICE" ||
    archetype === "ECOMMERCE" ||
    archetype === "AGENCY" ||
    archetype === "DIGITAL_PRODUCT" ||
    archetype === "CLINIC"
  ) {
    return archetype;
  }
  return "LOCAL_SERVICE";
}

export function normalizeStartMode(startMode?: string): DummyStartMode {
  return startMode === "ready_workspace" ? "ready_workspace" : "fresh_onboarding";
}

export function recommendedLandingPath(startMode: DummyStartMode): string {
  return startMode === "ready_workspace" ? "/app/key/void" : "/app/onboarding";
}
