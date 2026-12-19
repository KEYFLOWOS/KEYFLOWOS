import type { ModuleCapability, ModuleName } from '../key-cortex-connector.types';
import { REVENUE_AND_CRM_CAPABILITIES } from './revenue-and-crm.capabilities';
import { CONTENT_AND_COMMS_CAPABILITIES } from './content-and-comms.capabilities';
import { AUTOMATION_AND_FLOW_CAPABILITIES } from './automation-and-flow.capabilities';
import { INTELLIGENCE_AND_GENOME_CAPABILITIES } from './intelligence-and-genome.capabilities';
import { OPERATIONS_AND_DELIVERY_CAPABILITIES } from './operations-and-delivery.capabilities';
import { FINANCE_AND_PLATFORM_CAPABILITIES } from './finance-and-platform.capabilities';

const ALL_BY_MODULE = new Map<ModuleName, ModuleCapability>(
  [
  ...REVENUE_AND_CRM_CAPABILITIES,
  ...CONTENT_AND_COMMS_CAPABILITIES,
  ...AUTOMATION_AND_FLOW_CAPABILITIES,
  ...INTELLIGENCE_AND_GENOME_CAPABILITIES,
  ...OPERATIONS_AND_DELIVERY_CAPABILITIES,
  ...FINANCE_AND_PLATFORM_CAPABILITIES,
  ].map((cap) => [cap.module, cap]),
);

const CANONICAL_MODULE_ORDER: readonly ModuleName[] = [
  'crm',
  'commerce',
  'bookings',
  'content',
  'communications',
  'flow',
  'autopilot',
  'temporal',
  'inbox',
  'genome',
  'intelligence',
  'notifications',
  'projects',
  'social',
  'analytics',
  'finance',
  'settings',
  'activity',
];

export const KEY_CORTEX_MODULE_CAPABILITIES: ModuleCapability[] = CANONICAL_MODULE_ORDER.map((mod) => {
  const found = ALL_BY_MODULE.get(mod);
  if (!found) throw new Error(`Missing capability module definition: ${mod}`);
  return found;
});
