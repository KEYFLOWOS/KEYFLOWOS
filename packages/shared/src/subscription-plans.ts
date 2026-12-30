/**
 * Canonical subscription plan table & feature registry shared between
 * `apps/server/src/modules/subscriptions/plans.ts` and `apps/web`.
 *
 * Server-only AI credit metering and debt ledgers (`UNPRICED_ACKNOWLEDGED`)
 * remain in `apps/server/src/modules/subscriptions/plans.ts`.
 */

export interface PlanDefinition {
  id: string;
  name: string;
  tagline: string;
  priceTTD: number;
  priceUSD: number;
  features: string[];
  limits: {
    contacts: number;
    invoicesPerMonth: number;
    bookingsPerMonth: number;
    staffMembers: number;
    products: number;
    automations: number;
    aiCreditsPerMonth: number;
    aiSuggestions: boolean;
    customBranding: boolean;
    prioritySupport: boolean;
    quotesEnabled: boolean;
    socialPosts: number;
    onlineStore: boolean;
    marketplaceListings: number;
    warehouses: number;
    emailCampaigns: number;
    leadForms: number;
    expenses: number;
    reports: number;
    communityAccess: boolean;
    educationAccess: boolean;
    webhooks: number;
    calendarSync: boolean;
    recurringInvoices: boolean;
    advancedAnalytics: boolean;
  };
  popular?: boolean;
}

export type FeatureCategory = 'crm' | 'commerce' | 'bookings' | 'ai' | 'operations' | 'platform';

export interface FeatureDefinition {
  key: string;
  label: string;
  description: string;
  category: FeatureCategory;
  type: 'limit' | 'boolean';
  limitKey?: string;
  tiers: {
    FREE: number | boolean | string;
    FLOW: number | boolean | string;
    KEYFLOW: number | boolean | string;
  };
  icon?: string;
  billable?: boolean;
}

export const FEATURE_CATEGORIES: Record<FeatureCategory, { label: string; icon: string }> = {
  crm: { label: 'CRM & Contacts', icon: 'Users' },
  commerce: { label: 'Commerce & Invoicing', icon: 'CreditCard' },
  bookings: { label: 'Bookings & Calendar', icon: 'Calendar' },
  ai: { label: 'KEY Assistant & Automations', icon: 'Brain' },
  operations: { label: 'Team & Operations', icon: 'FolderKanban' },
  platform: { label: 'Platform & Support', icon: 'Shield' },
};

export const FEATURE_REGISTRY: FeatureDefinition[] = [
  { key: 'contacts', label: 'Contacts', description: 'CRM contacts & leads', category: 'crm', type: 'limit', limitKey: 'contacts', tiers: { FREE: 50, FLOW: 500, KEYFLOW: 'Unlimited' }, billable: true },
  { key: 'invoices', label: 'Invoices', description: 'Monthly invoices created (store orders and quick sales excluded)', category: 'commerce', type: 'limit', limitKey: 'invoicesPerMonth', tiers: { FREE: 5, FLOW: 'Unlimited', KEYFLOW: 'Unlimited' }, billable: true },
  { key: 'quotes', label: 'Quotes & Proposals', description: 'Create and send quotes', category: 'commerce', type: 'boolean', limitKey: 'quotesEnabled', tiers: { FREE: true, FLOW: true, KEYFLOW: true } },
  { key: 'recurring_invoices', label: 'Recurring Invoices', description: 'Scheduled recurring invoices', category: 'commerce', type: 'boolean', limitKey: 'recurringInvoices', tiers: { FREE: false, FLOW: true, KEYFLOW: true } },
  { key: 'products', label: 'Products & Services', description: 'Product catalog items', category: 'commerce', type: 'limit', limitKey: 'products', tiers: { FREE: 25, FLOW: 100, KEYFLOW: 'Unlimited' }, billable: true },
  { key: 'online_store', label: 'Online Store', description: 'Public storefront with cash & bank transfer checkout', category: 'commerce', type: 'boolean', limitKey: 'onlineStore', tiers: { FREE: true, FLOW: true, KEYFLOW: true } },
  { key: 'whatsapp_sharing', label: 'WhatsApp Sharing', description: 'Share invoices, quotes, and store links via WhatsApp', category: 'commerce', type: 'boolean', tiers: { FREE: true, FLOW: true, KEYFLOW: true } },
  { key: 'bookings', label: 'Bookings', description: 'Monthly bookings', category: 'bookings', type: 'limit', limitKey: 'bookingsPerMonth', tiers: { FREE: 25, FLOW: 100, KEYFLOW: 'Unlimited' }, billable: true },
  { key: 'ai_credits', label: 'KEY Credits', description: 'Monthly AI credits for KEY assistant features', category: 'ai', type: 'limit', limitKey: 'aiCreditsPerMonth', tiers: { FREE: 50, FLOW: 500, KEYFLOW: 'Fair use' }, billable: true },
  { key: 'automations', label: 'Playbook Automations', description: 'Event-driven automation rules', category: 'ai', type: 'limit', limitKey: 'automations', tiers: { FREE: 0, FLOW: 5, KEYFLOW: 'Unlimited' }, billable: true },
  { key: 'staff', label: 'Staff Members', description: 'Bookable staff seats', category: 'operations', type: 'limit', limitKey: 'staffMembers', tiers: { FREE: 1, FLOW: 5, KEYFLOW: 'Unlimited' }, billable: true },
  { key: 'priority_support', label: 'Priority Support', description: 'Dedicated support channel', category: 'platform', type: 'boolean', limitKey: 'prioritySupport', tiers: { FREE: false, FLOW: false, KEYFLOW: true } },
];

export const PLANS: Record<string, PlanDefinition> = {
  FREE: {
    id: 'FREE',
    name: 'Free',
    tagline: 'Get started with the essentials',
    priceTTD: 0,
    priceUSD: 0,
    features: [
      'Up to 50 contacts',
      '5 invoices per month',
      '25 bookings per month',
      '1 staff member',
      '25 products/services',
      'Quotes & proposals',
      'Online store (cash & bank transfer)',
      'Public booking page',
      'WhatsApp sharing',
      '50 AI credits/month',
    ],
    limits: {
      contacts: 50,
      invoicesPerMonth: 5,
      bookingsPerMonth: 25,
      staffMembers: 1,
      products: 25,
      automations: 0,
      aiCreditsPerMonth: 50,
      aiSuggestions: false,
      customBranding: false,
      prioritySupport: false,
      quotesEnabled: true,
      socialPosts: 0,
      onlineStore: true,
      marketplaceListings: 0,
      warehouses: 1,
      emailCampaigns: 0,
      leadForms: 1,
      expenses: -1,
      reports: 2,
      communityAccess: false,
      educationAccess: false,
      webhooks: 0,
      calendarSync: false,
      recurringInvoices: false,
      advancedAnalytics: false,
    },
  },
  FLOW: {
    id: 'FLOW',
    name: 'Flow',
    tagline: 'For growing businesses',
    priceTTD: 99,
    priceUSD: 15,
    popular: true,
    features: [
      'Up to 500 contacts',
      'Unlimited invoices',
      '100 bookings per month',
      '5 staff members',
      '100 products/services',
      '500 AI credits/month',
      'Quotes & proposals',
      'Recurring invoices',
      '5 automations',
      'Online store',
      'WhatsApp sharing',
    ],
    limits: {
      contacts: 500,
      invoicesPerMonth: -1,
      bookingsPerMonth: 100,
      staffMembers: 5,
      products: 100,
      automations: 5,
      aiCreditsPerMonth: 500,
      aiSuggestions: true,
      customBranding: true,
      prioritySupport: false,
      quotesEnabled: true,
      socialPosts: 0,
      onlineStore: true,
      marketplaceListings: 0,
      warehouses: 3,
      emailCampaigns: 0,
      leadForms: 10,
      expenses: -1,
      reports: 20,
      communityAccess: false,
      educationAccess: false,
      webhooks: 5,
      calendarSync: true,
      recurringInvoices: true,
      advancedAnalytics: false,
    },
  },
  KEYFLOW: {
    id: 'KEYFLOW',
    name: 'KEY Assistant',
    tagline: 'KEY assistant for your business',
    priceTTD: 249,
    priceUSD: 39,
    features: [
      'Unlimited contacts',
      'Unlimited invoices',
      'Unlimited bookings',
      'Unlimited staff members',
      'Unlimited products/services',
      'Unlimited automations',
      'Quotes & proposals',
      'Recurring invoices',
      'Online store',
      'WhatsApp sharing',
      'KEY assistant (fair-use AI credits)',
      'Priority support',
    ],
    limits: {
      contacts: -1,
      invoicesPerMonth: -1,
      bookingsPerMonth: -1,
      staffMembers: -1,
      products: -1,
      automations: -1,
      aiCreditsPerMonth: -1,
      aiSuggestions: true,
      customBranding: true,
      prioritySupport: true,
      quotesEnabled: true,
      socialPosts: 0,
      onlineStore: true,
      marketplaceListings: 0,
      warehouses: -1,
      emailCampaigns: 0,
      leadForms: -1,
      expenses: -1,
      reports: -1,
      communityAccess: false,
      educationAccess: false,
      webhooks: -1,
      calendarSync: true,
      recurringInvoices: true,
      advancedAnalytics: true,
    },
  },
};

export const TRIAL_DURATION_DAYS = 1;
