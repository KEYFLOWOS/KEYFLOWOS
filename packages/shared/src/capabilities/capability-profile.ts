/**
 * ATLAS-E6 CAP-ARCHETYPE-PACKS: the per-business capability profile
 * (packet Claude-RSCH-20261217-E6-r2, owner ruling LC-D63d, recommended answers
 * OQ1-OQ8 = A, B (OQ3), A ...).
 *
 * One switch per business: the active pack plus the owner's recorded
 * adjustments (OQ3=B) decide which engines and engine parts are on. Engines ask
 * isCapabilityOn / the server's isCapabilityEnabled(businessId, id, part?) and
 * never test a pack id, pilot slug, business id or industry word (LC-D57b,
 * D-388).
 *
 * Everything here is pure and deterministic (no I/O), shared by server and web.
 */
import {
  INDUSTRY_ARCHETYPE_PACKS,
  REUSABLE_CAPABILITY_IDS,
  getIndustryArchetypePack,
  isReusableCapabilityId,
  type IndustryArchetypePack,
  type ReusableCapabilityId,
} from './archetype-packs';
import { OPERATIONAL_NEED_CATALOG, type OperationalNeedId } from './adaptive-workspace';
import { scanForPhiViolation, type WorkspaceComplianceMode } from './non-phi-guard';
import { v1HiddenModuleForPath } from '../v1-modules';

/** The parts an engine can be switched on in (E3 r3, E4 r2 Q4=A). An engine without parts lists none. */
export const CAPABILITY_PARTS: Readonly<Record<ReusableCapabilityId, readonly string[]>> = Object.freeze({
  'CAP-NON-PHI-GUARD': [],
  'CAP-RECALL-AND-MAINTENANCE-CADENCE': [],
  'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': ['credentials', 'resources', 'commissions'],
  'CAP-SPLIT-PAYER-AND-DUES': ['payerSplit', 'membership'],
  'CAP-LOT-EXPIRY-UOM': [],
});

/**
 * The operational needs that route to an engine's own v1 page today (lintPack
 * rule 3, AC14). An engine whose v1 page does not exist yet (E3 commissions,
 * E4 payers and members) lists none until its sibling packet adds the page.
 */
export const CAPABILITY_SURFACE_NEEDS: Readonly<Partial<Record<ReusableCapabilityId, readonly OperationalNeedId[]>>> =
  Object.freeze({
    'CAP-RECALL-AND-MAINTENANCE-CADENCE': ['appointments_recalls'],
    'CAP-LOT-EXPIRY-UOM': ['fefo_lot_inventory'],
  });

/** Capabilities an owner may not adjust outside the pack: the non-PHI mode belongs to E1's endpoint. */
export const NON_ADJUSTABLE_CAPABILITIES: readonly ReusableCapabilityId[] = Object.freeze(['CAP-NON-PHI-GUARD']);

/**
 * Business.complianceData keys only their owning services write
 * (packet spec.dataModel.reservedKeys). The identity PATCH refuses them and the
 * identity read withholds them.
 */
export const PACK_RESERVED_KEYS = [
  'archetypePackId',
  'complianceMode',
  'enabledCapabilities',
  'activatedAt',
  'activatedBy',
  'packVersion',
  'capabilityParts',
  'capabilityOptions',
  'adjustments',
  'modeChangedAt',
  'modeChangedBy',
  'capabilityState',
  'forgeBlueprints',
] as const;

export type PackReservedKey = (typeof PACK_RESERVED_KEYS)[number];

export function isPackReservedKey(key: string): key is PackReservedKey {
  return (PACK_RESERVED_KEYS as readonly string[]).includes(key);
}

export type CapabilityOptionValue = boolean | number;

/** One owner change beyond the pack (OQ3=B), recorded with who and when. */
export interface CapabilityAdjustment {
  capabilityId: ReusableCapabilityId;
  on: boolean;
  parts?: Record<string, boolean>;
  options?: Record<string, CapabilityOptionValue>;
  /** The pack the adjustment was made under; re-applying that pack keeps it, another pack drops it. */
  packId: string | null;
  byUserId: string;
  at: string;
}

export interface CapabilityState {
  on: boolean;
  parts: Record<string, boolean>;
  options: Record<string, CapabilityOptionValue>;
}

export interface CapabilityProfile {
  packId: string | null;
  packLabel: string | null;
  packVersion: number | null;
  complianceMode: WorkspaceComplianceMode;
  enabled: Record<ReusableCapabilityId, CapabilityState>;
  terminology: IndustryArchetypePack['terminology'] | null;
  needs: OperationalNeedId[];
}

function isNonNegativeInt(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The scalar options a pack proposes for one engine (E5 lotExpiry today). */
function packOptionsOf(pack: IndustryArchetypePack | null, id: ReusableCapabilityId): Record<string, CapabilityOptionValue> {
  if (!pack) return {};
  if (id === 'CAP-LOT-EXPIRY-UOM') {
    const lot = pack.capabilityOptions['CAP-LOT-EXPIRY-UOM']?.lotExpiry;
    return lot ? { ...lot } : {};
  }
  return {};
}

function packPartsOf(pack: IndustryArchetypePack | null, id: ReusableCapabilityId, on: boolean): Record<string, boolean> {
  const names = CAPABILITY_PARTS[id];
  const out: Record<string, boolean> = {};
  if (names.length === 0) return out;
  let declared: Record<string, boolean> | undefined;
  if (pack && id === 'CAP-CREDENTIALS-RESOURCES-COMMISSIONS') {
    declared = pack.capabilityOptions['CAP-CREDENTIALS-RESOURCES-COMMISSIONS']?.parts;
  } else if (pack && id === 'CAP-SPLIT-PAYER-AND-DUES') {
    declared = pack.capabilityOptions['CAP-SPLIT-PAYER-AND-DUES']?.parts;
  }
  for (const name of names) {
    out[name] = on && (declared ? declared[name] === true : true);
  }
  return out;
}

function orderNeeds(needs: Iterable<OperationalNeedId>): OperationalNeedId[] {
  const set = new Set(needs);
  return OPERATIONAL_NEED_CATALOG.filter((n) => set.has(n.id))
    .sort((a, b) => a.stageOrder - b.stageOrder)
    .map((n) => n.id);
}

function emptyEnabled(): Record<ReusableCapabilityId, CapabilityState> {
  const out = {} as Record<ReusableCapabilityId, CapabilityState>;
  for (const id of REUSABLE_CAPABILITY_IDS) {
    out[id] = { on: false, parts: packPartsOf(null, id, false), options: {} };
  }
  return out;
}

/**
 * Applies owner adjustments, in order, to an engine map (OQ3=B). The non-PHI
 * guard, unknown ids, unknown parts and options whose type differs from the
 * pack's are ignored, so a stored adjustment can never widen what an engine
 * understands.
 */
export function applyCapabilityAdjustments(
  enabled: Record<ReusableCapabilityId, CapabilityState>,
  adjustments: readonly CapabilityAdjustment[],
  pack: IndustryArchetypePack | null = null,
): Record<ReusableCapabilityId, CapabilityState> {
  const out = {} as Record<ReusableCapabilityId, CapabilityState>;
  for (const id of REUSABLE_CAPABILITY_IDS) {
    const s = enabled[id] ?? { on: false, parts: {}, options: {} };
    out[id] = { on: s.on, parts: { ...s.parts }, options: { ...s.options } };
  }
  for (const adj of adjustments) {
    if (!adj || !isReusableCapabilityId(adj.capabilityId)) continue;
    if (NON_ADJUSTABLE_CAPABILITIES.includes(adj.capabilityId)) continue;
    const id = adj.capabilityId;
    const state = out[id];
    const wasOn = state.on;
    state.on = adj.on === true;
    const partNames = CAPABILITY_PARTS[id];
    if (state.on && !wasOn) {
      // Switched on beyond the pack: the pack's proposed parts (or all) and options apply.
      const fresh = packPartsOf(pack, id, true);
      const anyDeclared = Object.values(fresh).some(Boolean);
      for (const name of partNames) state.parts[name] = anyDeclared ? fresh[name] : true;
      if (Object.keys(state.options).length === 0) state.options = packOptionsOf(pack, id);
    }
    if (adj.parts && isPlainObject(adj.parts)) {
      for (const [name, value] of Object.entries(adj.parts)) {
        if (partNames.includes(name) && typeof value === 'boolean') state.parts[name] = value;
      }
    }
    if (adj.options && isPlainObject(adj.options)) {
      for (const [name, value] of Object.entries(adj.options)) {
        if (!Object.prototype.hasOwnProperty.call(state.options, name)) continue;
        const current = state.options[name];
        if (typeof value === typeof current && (typeof value !== 'number' || Number.isInteger(value))) {
          state.options[name] = value;
        }
      }
    }
    if (!state.on) {
      for (const name of partNames) state.parts[name] = false;
    }
  }
  return out;
}

function needsFor(pack: IndustryArchetypePack | null, enabled: Record<ReusableCapabilityId, CapabilityState>): OperationalNeedId[] {
  const needs = new Set<OperationalNeedId>(pack ? pack.defaultNeeds : []);
  const surfaceOfOn = new Set<OperationalNeedId>();
  for (const id of REUSABLE_CAPABILITY_IDS) {
    if (enabled[id].on) for (const n of CAPABILITY_SURFACE_NEEDS[id] ?? []) surfaceOfOn.add(n);
  }
  for (const id of REUSABLE_CAPABILITY_IDS) {
    for (const n of CAPABILITY_SURFACE_NEEDS[id] ?? []) {
      if (enabled[id].on) needs.add(n);
      else if (!surfaceOfOn.has(n)) needs.delete(n);
    }
  }
  return orderNeeds(needs);
}

/**
 * The profile a pack (or no pack) plus owner adjustments gives. Deterministic,
 * no I/O. resolveCapabilityProfile(null) is the no-pack profile: every engine
 * off (migration M1b), mode STANDARD, no needs.
 */
export function resolveCapabilityProfile(
  pack: IndustryArchetypePack | null,
  adjustments: readonly CapabilityAdjustment[] = [],
): CapabilityProfile {
  const base = emptyEnabled();
  if (pack) {
    for (const id of REUSABLE_CAPABILITY_IDS) {
      const on = pack.enabledCapabilities.includes(id);
      base[id] = { on, parts: packPartsOf(pack, id, on), options: on ? packOptionsOf(pack, id) : {} };
    }
  }
  const enabled = applyCapabilityAdjustments(base, adjustments, pack);
  return {
    packId: pack?.packId ?? null,
    packLabel: pack?.label ?? null,
    packVersion: pack?.packVersion ?? null,
    complianceMode: pack?.complianceMode ?? 'STANDARD',
    enabled,
    terminology: pack ? { ...pack.terminology } : null,
    needs: needsFor(pack, enabled),
  };
}

/** The scalar options an owner may set per engine, with their type (E5 r2 packOptions). */
export const CAPABILITY_OPTION_TYPES: Readonly<Record<ReusableCapabilityId, Readonly<Record<string, 'boolean' | 'int'>>>> =
  Object.freeze({
    'CAP-NON-PHI-GUARD': {},
    'CAP-RECALL-AND-MAINTENANCE-CADENCE': {},
    'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {},
    'CAP-SPLIT-PAYER-AND-DUES': {},
    'CAP-LOT-EXPIRY-UOM': {
      enabled: 'boolean',
      defaultWarningDays: 'int',
      defaultCriticalDays: 'int',
      minRemainingShelfLifeDays: 'int',
      traceLotsToCustomers: 'boolean',
      invoiceStockOut: 'boolean',
    },
  });

/**
 * The problems of an owner adjustment body (PUT capability-profile/:capabilityId):
 * known engine, adjustable, known parts with boolean values, known options of
 * the right type (integers non-negative), and for lots critical <= warning once
 * merged over `current` options. Empty when acceptable.
 */
export function capabilityAdjustmentProblems(
  capabilityId: string,
  body: { on?: unknown; parts?: unknown; options?: unknown },
  current: Record<string, CapabilityOptionValue> = {},
): string[] {
  if (!isReusableCapabilityId(capabilityId)) return [`unknown capability ${capabilityId.slice(0, 64)}`];
  if (NON_ADJUSTABLE_CAPABILITIES.includes(capabilityId)) {
    return [`${capabilityId} is not adjustable here: the compliance mode has its own endpoint`];
  }
  const problems: string[] = [];
  if (typeof body.on !== 'boolean') problems.push('on must be a boolean');
  if (body.parts !== undefined) {
    if (!isPlainObject(body.parts)) problems.push('parts must be an object of booleans');
    else {
      for (const [name, value] of Object.entries(body.parts)) {
        if (!CAPABILITY_PARTS[capabilityId].includes(name)) problems.push(`unknown part ${name.slice(0, 32)}`);
        else if (typeof value !== 'boolean') problems.push(`part ${name} must be a boolean`);
      }
    }
  }
  if (body.options !== undefined) {
    if (!isPlainObject(body.options)) problems.push('options must be an object');
    else {
      const types = CAPABILITY_OPTION_TYPES[capabilityId];
      for (const [name, value] of Object.entries(body.options)) {
        const type = types[name];
        if (!type) problems.push(`unknown option ${name.slice(0, 32)}`);
        else if (type === 'boolean' && typeof value !== 'boolean') problems.push(`option ${name} must be a boolean`);
        else if (type === 'int' && !isNonNegativeInt(value)) problems.push(`option ${name} must be a non-negative integer`);
      }
      if (capabilityId === 'CAP-LOT-EXPIRY-UOM' && problems.length === 0) {
        const merged = { ...current, ...(body.options as Record<string, CapabilityOptionValue>) };
        if (
          typeof merged.defaultCriticalDays === 'number' &&
          typeof merged.defaultWarningDays === 'number' &&
          merged.defaultCriticalDays > merged.defaultWarningDays
        ) {
          problems.push('defaultCriticalDays must not exceed defaultWarningDays');
        }
      }
    }
  }
  return problems;
}

/**
 * A stored profile with one more owner adjustment applied (OQ3=B). The stored
 * snapshot already holds earlier adjustments, so only the new one is applied;
 * the mode and pack are kept.
 */
export function applyAdjustmentToProfile(profile: CapabilityProfile, adjustment: CapabilityAdjustment): CapabilityProfile {
  const pack = profile.packId ? getIndustryArchetypePack(profile.packId) : null;
  const enabled = applyCapabilityAdjustments(profile.enabled, [adjustment], pack);
  return { ...profile, enabled, needs: needsFor(pack, enabled) };
}

/** isCapabilityOn(profile, id, part?): part is ignored for an engine without parts; an unknown part is off. */
export function isCapabilityOn(profile: CapabilityProfile | null | undefined, capabilityId: string, part?: string): boolean {
  if (!profile || !isReusableCapabilityId(capabilityId)) return false;
  const state = profile.enabled[capabilityId];
  if (!state || state.on !== true) return false;
  if (part === undefined || part === '') return true;
  const names = CAPABILITY_PARTS[capabilityId];
  if (names.length === 0) return true;
  if (!names.includes(part)) return false;
  return state.parts[part] === true;
}

/** The scalar options of one engine (E5 lotExpiry); empty when the engine is off. */
export function getProfileCapabilityOptions(
  profile: CapabilityProfile | null | undefined,
  capabilityId: string,
): Record<string, CapabilityOptionValue> {
  if (!profile || !isReusableCapabilityId(capabilityId)) return {};
  const state = profile.enabled[capabilityId];
  if (!state || !state.on) return {};
  return { ...state.options };
}

export interface CapabilityPartChange {
  capabilityId: ReusableCapabilityId;
  part: string;
  from: boolean;
  to: boolean;
}

export interface CapabilityProfileDiff {
  fromPackId: string | null;
  toPackId: string | null;
  turnedOn: ReusableCapabilityId[];
  turnedOff: ReusableCapabilityId[];
  partsChanged: CapabilityPartChange[];
  optionsChanged: Array<{ capabilityId: ReusableCapabilityId; option: string; from: CapabilityOptionValue | null; to: CapabilityOptionValue | null }>;
  modeFrom: WorkspaceComplianceMode;
  modeTo: WorkspaceComplianceMode;
  needsAdded: OperationalNeedId[];
  needsRemoved: OperationalNeedId[];
}

/** What changes between two profiles, for the preview and the event (no engine data). */
export function diffProfiles(before: CapabilityProfile, after: CapabilityProfile): CapabilityProfileDiff {
  const turnedOn: ReusableCapabilityId[] = [];
  const turnedOff: ReusableCapabilityId[] = [];
  const partsChanged: CapabilityPartChange[] = [];
  const optionsChanged: CapabilityProfileDiff['optionsChanged'] = [];
  for (const id of REUSABLE_CAPABILITY_IDS) {
    const a = before.enabled[id];
    const b = after.enabled[id];
    if (!a.on && b.on) turnedOn.push(id);
    if (a.on && !b.on) turnedOff.push(id);
    for (const part of CAPABILITY_PARTS[id]) {
      const from = a.parts[part] === true;
      const to = b.parts[part] === true;
      if (from !== to) partsChanged.push({ capabilityId: id, part, from, to });
    }
    const keys = new Set([...Object.keys(a.options), ...Object.keys(b.options)]);
    for (const option of [...keys].sort()) {
      const from = Object.prototype.hasOwnProperty.call(a.options, option) ? a.options[option] : null;
      const to = Object.prototype.hasOwnProperty.call(b.options, option) ? b.options[option] : null;
      if (from !== to) optionsChanged.push({ capabilityId: id, option, from, to });
    }
  }
  const beforeNeeds = new Set(before.needs);
  const afterNeeds = new Set(after.needs);
  return {
    fromPackId: before.packId,
    toPackId: after.packId,
    turnedOn,
    turnedOff,
    partsChanged,
    optionsChanged,
    modeFrom: before.complianceMode,
    modeTo: after.complianceMode,
    needsAdded: after.needs.filter((n) => !beforeNeeds.has(n)),
    needsRemoved: before.needs.filter((n) => !afterNeeds.has(n)),
  };
}

/** True when the diff changes nothing an owner would see. */
export function isEmptyProfileDiff(diff: CapabilityProfileDiff): boolean {
  return (
    diff.fromPackId === diff.toPackId &&
    diff.turnedOn.length === 0 &&
    diff.turnedOff.length === 0 &&
    diff.partsChanged.length === 0 &&
    diff.optionsChanged.length === 0 &&
    diff.modeFrom === diff.modeTo &&
    diff.needsAdded.length === 0 &&
    diff.needsRemoved.length === 0
  );
}

// ---------------------------------------------------------------------------
// Stored snapshot (Business.complianceData) <-> profile
// ---------------------------------------------------------------------------

/** The pack keys an activation or adjustment writes into Business.complianceData. */
export interface StoredCapabilitySnapshot {
  archetypePackId: string | null;
  packVersion: number | null;
  complianceMode: WorkspaceComplianceMode;
  enabledCapabilities: ReusableCapabilityId[];
  capabilityParts: Record<string, Record<string, boolean>>;
  capabilityOptions: Record<string, Record<string, CapabilityOptionValue>>;
}

/** The snapshot of a profile, materialised so E1-E4 readers and existing rows keep working. */
export function snapshotOfProfile(profile: CapabilityProfile): StoredCapabilitySnapshot {
  const enabledCapabilities: ReusableCapabilityId[] = [];
  const capabilityParts: Record<string, Record<string, boolean>> = {};
  const capabilityOptions: Record<string, Record<string, CapabilityOptionValue>> = {};
  for (const id of REUSABLE_CAPABILITY_IDS) {
    const s = profile.enabled[id];
    if (s.on) enabledCapabilities.push(id);
    if (CAPABILITY_PARTS[id].length > 0) capabilityParts[id] = { ...s.parts };
    if (Object.keys(s.options).length > 0) capabilityOptions[id] = { ...s.options };
  }
  return {
    archetypePackId: profile.packId,
    packVersion: profile.packVersion,
    complianceMode: profile.complianceMode,
    enabledCapabilities,
    capabilityParts,
    capabilityOptions,
  };
}

/** The adjustments stored in a complianceData bag (malformed entries dropped). */
export function readStoredAdjustments(complianceData: unknown): CapabilityAdjustment[] {
  const bag = isPlainObject(complianceData) ? complianceData : {};
  if (!Array.isArray(bag.adjustments)) return [];
  const out: CapabilityAdjustment[] = [];
  for (const raw of bag.adjustments) {
    if (!isPlainObject(raw) || !isReusableCapabilityId(raw.capabilityId) || typeof raw.on !== 'boolean') continue;
    out.push({
      capabilityId: raw.capabilityId,
      on: raw.on,
      parts: isPlainObject(raw.parts) ? (raw.parts as Record<string, boolean>) : undefined,
      options: isPlainObject(raw.options) ? (raw.options as Record<string, CapabilityOptionValue>) : undefined,
      packId: typeof raw.packId === 'string' ? raw.packId : null,
      byUserId: typeof raw.byUserId === 'string' ? raw.byUserId : '',
      at: typeof raw.at === 'string' ? raw.at : '',
    });
  }
  return out;
}

/** The adjustments that still apply when `packId` is (re-)applied: those made under that same pack. */
export function adjustmentsKeptOnActivation(
  adjustments: readonly CapabilityAdjustment[],
  packId: string,
): CapabilityAdjustment[] {
  return adjustments.filter(
    (a) => a.packId === packId && isReusableCapabilityId(a.capabilityId) && !NON_ADJUSTABLE_CAPABILITIES.includes(a.capabilityId),
  );
}

function storedPackId(bag: Record<string, unknown>, archetype?: string | null): string | null {
  if (typeof bag.archetypePackId === 'string') return bag.archetypePackId;
  if (typeof archetype === 'string' && getIndustryArchetypePack(archetype)) return archetype;
  return null;
}

/**
 * The profile a business has, read from its stored snapshot (OQ7=A: a deploy
 * that changes a pack never changes a business; the stored snapshot stays until
 * the owner re-applies the pack). A business with a known pack id but no
 * snapshot yet (rows from before E6) reads as that pack's code profile.
 * Business.archetype is used only when complianceData has no pack id and it
 * names a pack (the E1 resolver's fallback, migration M1).
 */
export function readStoredCapabilityProfile(complianceData: unknown, archetype?: string | null): CapabilityProfile {
  const bag = isPlainObject(complianceData) ? complianceData : {};
  const packId = storedPackId(bag, archetype);
  const pack = packId ? getIndustryArchetypePack(packId) : null;
  const storedMode: WorkspaceComplianceMode | null =
    bag.complianceMode === 'NON_PHI_PRACTICE' ? 'NON_PHI_PRACTICE' : bag.complianceMode === 'STANDARD' ? 'STANDARD' : null;

  if (!Array.isArray(bag.enabledCapabilities)) {
    const profile = resolveCapabilityProfile(pack, readStoredAdjustments(bag));
    return storedMode ? { ...profile, complianceMode: storedMode } : profile;
  }

  const enabled = emptyEnabled();
  const storedParts = isPlainObject(bag.capabilityParts) ? bag.capabilityParts : {};
  const storedOptions = isPlainObject(bag.capabilityOptions) ? bag.capabilityOptions : {};
  for (const id of REUSABLE_CAPABILITY_IDS) {
    const on = (bag.enabledCapabilities as unknown[]).includes(id);
    const parts = packPartsOf(pack, id, on);
    const sp = storedParts[id];
    if (on && isPlainObject(sp)) {
      for (const name of CAPABILITY_PARTS[id]) {
        if (typeof sp[name] === 'boolean') parts[name] = sp[name] as boolean;
      }
    }
    let options: Record<string, CapabilityOptionValue> = on ? packOptionsOf(pack, id) : {};
    const so = storedOptions[id];
    if (on && isPlainObject(so)) {
      const fromStore: Record<string, CapabilityOptionValue> = {};
      for (const [k, v] of Object.entries(so)) {
        if (typeof v === 'boolean' || (typeof v === 'number' && Number.isInteger(v))) fromStore[k] = v;
      }
      options = { ...options, ...fromStore };
    }
    enabled[id] = { on, parts, options };
  }
  const packVersion =
    typeof bag.packVersion === 'number' && Number.isInteger(bag.packVersion) ? bag.packVersion : pack ? 1 : null;
  return {
    packId: pack ? pack.packId : null,
    packLabel: pack?.label ?? null,
    packVersion,
    complianceMode: storedMode ?? pack?.complianceMode ?? 'STANDARD',
    enabled,
    terminology: pack ? { ...pack.terminology } : null,
    needs: needsFor(pack, enabled),
  };
}

/**
 * The complianceData bag as the identity read answers it (packet
 * spec.server.identityRead): reserved keys removed, boolean checklist keys only.
 */
export function publicComplianceChecklist(complianceData: unknown): Record<string, boolean> {
  const bag = isPlainObject(complianceData) ? complianceData : {};
  const out: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(bag)) {
    if (isPackReservedKey(key)) continue;
    if (typeof value === 'boolean') out[key] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// lintPack (US6, AC2, AC16)
// ---------------------------------------------------------------------------

export type PackLintCode =
  | 'PACK_ID_INVALID'
  | 'PACK_VERSION_INVALID'
  | 'UNKNOWN_CAPABILITY'
  | 'NON_PHI_WITHOUT_GUARD'
  | 'GUARD_WITHOUT_NON_PHI'
  | 'CAPABILITY_WITHOUT_NEED'
  | 'UNKNOWN_NEED'
  | 'NEED_HIDDEN_ROUTE'
  | 'DUPLICATE_RULE_ID'
  | 'CADENCE_DAYS_INVALID'
  | 'MONEY_NOT_INTEGER'
  | 'LOT_DAYS_INVALID'
  | 'UNKNOWN_PART'
  | 'PHI_IN_PACK_TEXT';

export interface PackLintProblem {
  code: PackLintCode;
  detail: string;
}

const isBps = (v: unknown): boolean => isNonNegativeInt(v) && (v as number) <= 10_000;

function lintCadence(list: readonly unknown[] | undefined, where: string, problems: PackLintProblem[]): void {
  if (!list) return;
  const seen = new Set<string>();
  for (const raw of list) {
    const rule = isPlainObject(raw) ? raw : {};
    const ruleId = String(rule.ruleId ?? '');
    if (seen.has(ruleId)) problems.push({ code: 'DUPLICATE_RULE_ID', detail: `${where}: ruleId ${ruleId} repeated` });
    seen.add(ruleId);
    if (!isNonNegativeInt(rule.intervalDays) || !isNonNegativeInt(rule.leadNoticeDays)) {
      problems.push({ code: 'CADENCE_DAYS_INVALID', detail: `${where}: ${ruleId} intervalDays/leadNoticeDays must be non-negative integers` });
    }
  }
}

/** The display text of a pack, scanned for clinical data (LC-D57c). Detection cues are not display text. */
function packText(pack: IndustryArchetypePack): Record<string, unknown> {
  const e3 = pack.capabilityOptions['CAP-CREDENTIALS-RESOURCES-COMMISSIONS'];
  const e4 = pack.capabilityOptions['CAP-SPLIT-PAYER-AND-DUES'];
  return {
    label: pack.label,
    terminology: { ...pack.terminology },
    credentialCodes: [...pack.defaultRequiredCredentials, ...(e3?.suggestedCredentialCodes ?? [])],
    resourceKinds: [...(e3?.resourceKinds ?? [])],
    cadenceLabels: [
      ...pack.defaultCadenceRules.map((r) => r.label),
      ...(pack.capabilityOptions['CAP-RECALL-AND-MAINTENANCE-CADENCE']?.cadenceRules ?? []).map((r) => r.label),
    ],
    planLabels: (e4?.defaultPlans ?? []).map((p) => p.label),
  };
}

/**
 * The problems a pack has (empty when it is consistent). Rules: known
 * capability ids; NON_PHI_PRACTICE iff CAP-NON-PHI-GUARD (E1 AC14); every
 * enabled engine with a v1 page has a default need routing to it; every default
 * need is known and routes to a v1 page; cadence ruleIds unique and days
 * non-negative integers; money seeds integer minor units and bps integers
 * 0-10000; lot day options non-negative integers with critical <= warning;
 * parts known; no clinical data in pack text.
 */
export function lintPack(pack: IndustryArchetypePack): PackLintProblem[] {
  const problems: PackLintProblem[] = [];
  if (typeof pack.packId !== 'string' || !/^[a-z][a-z0-9_]*$/.test(pack.packId)) {
    problems.push({ code: 'PACK_ID_INVALID', detail: `packId ${String(pack.packId)}` });
  }
  if (!Number.isInteger(pack.packVersion) || pack.packVersion < 1) {
    problems.push({ code: 'PACK_VERSION_INVALID', detail: `packVersion ${String(pack.packVersion)}` });
  }

  const known: ReusableCapabilityId[] = [];
  for (const id of pack.enabledCapabilities as readonly string[]) {
    if (isReusableCapabilityId(id)) known.push(id);
    else problems.push({ code: 'UNKNOWN_CAPABILITY', detail: id });
  }
  const hasGuard = known.includes('CAP-NON-PHI-GUARD');
  if (pack.complianceMode === 'NON_PHI_PRACTICE' && !hasGuard) {
    problems.push({ code: 'NON_PHI_WITHOUT_GUARD', detail: pack.packId });
  }
  if (pack.complianceMode !== 'NON_PHI_PRACTICE' && hasGuard) {
    problems.push({ code: 'GUARD_WITHOUT_NON_PHI', detail: pack.packId });
  }

  const needIds = new Set<string>(OPERATIONAL_NEED_CATALOG.map((n) => n.id));
  for (const need of pack.defaultNeeds as readonly string[]) {
    if (!needIds.has(need)) {
      problems.push({ code: 'UNKNOWN_NEED', detail: need });
      continue;
    }
    const spec = OPERATIONAL_NEED_CATALOG.find((n) => n.id === need);
    if (spec && v1HiddenModuleForPath(spec.href) !== undefined) {
      problems.push({ code: 'NEED_HIDDEN_ROUTE', detail: `${need} -> ${spec.href}` });
    }
  }
  for (const id of known) {
    const surface = CAPABILITY_SURFACE_NEEDS[id];
    if (!surface || surface.length === 0) continue;
    if (!surface.some((n) => pack.defaultNeeds.includes(n))) {
      problems.push({ code: 'CAPABILITY_WITHOUT_NEED', detail: `${id} needs one of ${surface.join(', ')}` });
    }
  }

  lintCadence(pack.defaultCadenceRules, 'defaultCadenceRules', problems);
  lintCadence(pack.capabilityOptions['CAP-RECALL-AND-MAINTENANCE-CADENCE']?.cadenceRules, 'capabilityOptions.cadenceRules', problems);

  const e3 = pack.capabilityOptions['CAP-CREDENTIALS-RESOURCES-COMMISSIONS'];
  if (e3) {
    for (const part of Object.keys(e3.parts ?? {})) {
      if (!CAPABILITY_PARTS['CAP-CREDENTIALS-RESOURCES-COMMISSIONS'].includes(part)) {
        problems.push({ code: 'UNKNOWN_PART', detail: `CAP-CREDENTIALS-RESOURCES-COMMISSIONS.${part}` });
      }
    }
    const plan = e3.commissionPlanTemplate;
    if (plan) {
      if (plan.flatRateBps !== undefined && !isBps(plan.flatRateBps)) {
        problems.push({ code: 'MONEY_NOT_INTEGER', detail: `commissionPlanTemplate.flatRateBps ${String(plan.flatRateBps)}` });
      }
      for (const tier of plan.tiers ?? []) {
        if (!isNonNegativeInt(tier.fromMinor) || !isBps(tier.rateBps)) {
          problems.push({ code: 'MONEY_NOT_INTEGER', detail: `commissionPlanTemplate.tiers ${JSON.stringify(tier)}` });
        }
      }
    }
  }
  const e4 = pack.capabilityOptions['CAP-SPLIT-PAYER-AND-DUES'];
  if (e4) {
    for (const part of Object.keys(e4.parts ?? {})) {
      if (!CAPABILITY_PARTS['CAP-SPLIT-PAYER-AND-DUES'].includes(part)) {
        problems.push({ code: 'UNKNOWN_PART', detail: `CAP-SPLIT-PAYER-AND-DUES.${part}` });
      }
    }
    for (const plan of e4.defaultPlans ?? []) {
      if (!isNonNegativeInt(plan.amountMinor) || !isNonNegativeInt(plan.intervalDays)) {
        problems.push({ code: 'MONEY_NOT_INTEGER', detail: `defaultPlans ${plan.planCode}` });
      }
    }
    if (e4.defaultAgreementTemplate && !isBps(e4.defaultAgreementTemplate.coverageBps)) {
      problems.push({ code: 'MONEY_NOT_INTEGER', detail: 'defaultAgreementTemplate.coverageBps' });
    }
  }
  const lot = pack.capabilityOptions['CAP-LOT-EXPIRY-UOM']?.lotExpiry;
  if (lot) {
    const daysOk =
      isNonNegativeInt(lot.defaultWarningDays) &&
      isNonNegativeInt(lot.defaultCriticalDays) &&
      isNonNegativeInt(lot.minRemainingShelfLifeDays);
    if (!daysOk || lot.defaultCriticalDays > lot.defaultWarningDays) {
      problems.push({
        code: 'LOT_DAYS_INVALID',
        detail: `lotExpiry warning ${String(lot.defaultWarningDays)} critical ${String(lot.defaultCriticalDays)} shelf ${String(lot.minRemainingShelfLifeDays)}`,
      });
    }
  }

  const phi = scanForPhiViolation(packText(pack), 'NON_PHI_PRACTICE');
  if (!phi.allowed) {
    problems.push({ code: 'PHI_IN_PACK_TEXT', detail: phi.violations.map((v) => v.path).join(', ') });
  }
  return problems;
}

/** Every pack in INDUSTRY_ARCHETYPE_PACKS with its problems (CI: all empty). */
export function lintAllPacks(): Array<{ packId: string; problems: PackLintProblem[] }> {
  return Object.values(INDUSTRY_ARCHETYPE_PACKS).map((p) => ({ packId: p.packId, problems: lintPack(p) }));
}
