/**
 * KEYFLOWOS Sovereign Agent Room Core Engine (Wave 17).
 *
 * 100% deterministic, zero external dependencies ($0 LLM cost, D-403 compliant).
 * Implements gold-standard multi-agent coordination primitives:
 *   - Linux Foundation A2A Agent Cards + Task States (submitted | working | input-required | completed | failed)
 *   - CNCF CloudEvents v1.0 + W3C Trace Context (traceparent) + Hybrid Logical Clocks (HLC)
 *   - CaMeL Security Boundary (Debenedetti et al. 2025): control/data flow segregation & capability tags
 *   - Enterprise Integration Patterns: Idempotent Receiver, Claim-Check SHA-256, Dead-Letter SLA
 *   - Beads + DDIA Ch. 11: Append-only JSONL System of Record -> disposable derived views
 *   - Zep/Graphiti Bi-Temporal Memory: non-destructive invalidatesEventId retirement
 *   - MemGPT/Letta Virtual Context: strictly capped <= 2 KB Core Memory snapshot per role
 */

import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUnifiedLegacySources } from './sync-room-sources.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const REPO_ROOT = resolve(__dirname, '../..');

export const DEFAULT_CARDS_PATH = resolve(REPO_ROOT, 'architecture/agent-room/AGENT-CARDS.json');
export const DEFAULT_EVENTS_PATH = resolve(REPO_ROOT, 'architecture/agent-room/events.jsonl');
export const DEFAULT_SUMMARY_PATH = resolve(REPO_ROOT, 'architecture/agent-room/ROOM-SUMMARY.json');

export const VALID_STATES = new Set([
  'submitted',
  'working',
  'input-required',
  'completed',
  'failed',
]);

export const VALID_VISIBILITIES = new Set(['public', 'private']);
export const VALID_CAPABILITIES = new Set(['founder-ruling', 'trusted-directive', 'untrusted-data']);
export const VALID_EVENT_TYPES = new Set([
  'agent.status.announced',
  'agent.handoff.requested',
  'agent.handoff.accepted',
  'agent.review.posted',
  'agent.fact.invalidated',
  'founder.decision.requested',
  'founder.decision.recorded',
  'external.input.quarantined',
]);

const SHA256_RE = /^[a-f0-9]{64}$/;
const TRACEPARENT_RE = /^00-[a-f0-9]{32}-[a-f0-9]{16}-0[01]$/;
const HLC_RE = /^\d{15}-\d{4}-[a-z0-9-]+$/;
const CLAIM_SCHEME_RE = /^(repo|private-git|gdrive|github):\/\/.+$/;

export function sha256Hex(content) {
  return createHash('sha256').update(content).digest('hex');
}

export function createHlc(nodeId = 'agent-room', nowMs = Date.now(), counter = 0) {
  const safeNode = String(nodeId).replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'agent-room';
  const paddedTime = String(Math.max(0, Math.floor(nowMs))).padStart(15, '0');
  const paddedCounter = String(Math.max(0, Math.floor(counter))).padStart(4, '0');
  return `${paddedTime}-${paddedCounter}-${safeNode}`;
}

export function createTraceparent() {
  const traceId = randomBytes(16).toString('hex');
  const spanId = randomBytes(8).toString('hex');
  return `00-${traceId}-${spanId}-01`;
}

export function loadAgentCards(cardsPath = DEFAULT_CARDS_PATH) {
  const raw = readFileSync(cardsPath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.agents) || parsed.agents.length === 0) {
    throw new Error('AGENT-CARDS.json must contain a non-empty agents array');
  }
  const byId = new Map();
  for (const agent of parsed.agents) {
    if (!agent?.id || typeof agent.id !== 'string' || !agent.id.startsWith('@')) {
      throw new Error(`Invalid agent id in AGENT-CARDS.json: ${String(agent?.id)}`);
    }
    byId.set(agent.id, agent);
  }
  return { raw: parsed, agents: parsed.agents, byId };
}

export function verifyClaimCheck(claimCheck, repoRoot = REPO_ROOT) {
  if (!claimCheck) return { valid: true };
  if (typeof claimCheck !== 'object') {
    return { valid: false, reason: 'claimCheck must be an object' };
  }
  if (typeof claimCheck.uri !== 'string' || !CLAIM_SCHEME_RE.test(claimCheck.uri)) {
    return { valid: false, reason: `Invalid claimCheck.uri scheme: ${String(claimCheck.uri)}` };
  }
  if (typeof claimCheck.sha256 !== 'string' || !SHA256_RE.test(claimCheck.sha256)) {
    return { valid: false, reason: 'claimCheck.sha256 must be a 64-char lowercase hex digest' };
  }
  if (claimCheck.uri.startsWith('repo://')) {
    const rel = claimCheck.uri.slice('repo://'.length);
    if (rel.includes('..') || rel.startsWith('/')) {
      return { valid: false, reason: `Path traversal rejected in claimCheck.uri: ${claimCheck.uri}` };
    }
    const abs = resolve(repoRoot, rel);
    if (!existsSync(abs)) {
      return { valid: false, reason: `Claim-check target missing on disk: ${rel}` };
    }
    const actual = sha256Hex(readFileSync(abs));
    if (actual !== claimCheck.sha256) {
      return { valid: false, reason: `Claim-check SHA-256 mismatch for ${rel}` };
    }
  }
  return { valid: true };
}

/**
 * CaMeL Security Boundary (Debenedetti et al., 2025):
 * Segregates trusted control-plane directives from untrusted external data.
 */
export function classifyTrustBoundary(event, cardsById) {
  const senderCard = cardsById.get(event.from);
  const declaredCap = event?.trust?.capability;

  if (!senderCard) {
    if (declaredCap && declaredCap !== 'untrusted-data') {
      return {
        allowed: false,
        quarantined: true,
        effectiveCapability: 'untrusted-data',
        reason: `CaMeL violation (ASI01/ASI03): unregistered sender "${event.from}" cannot claim "${declaredCap}"`,
      };
    }
    return {
      allowed: true,
      quarantined: true,
      effectiveCapability: 'untrusted-data',
      reason: 'External input quarantined as data-only',
    };
  }

  if (declaredCap === 'founder-ruling' && senderCard.id !== '@founder') {
    return {
      allowed: false,
      quarantined: true,
      effectiveCapability: 'untrusted-data',
      reason: `CaMeL violation (ASI03): only @founder may emit founder-ruling (got ${senderCard.id})`,
    };
  }

  if (event.type === 'founder.decision.recorded' && senderCard.id !== '@founder') {
    return {
      allowed: false,
      quarantined: true,
      effectiveCapability: 'untrusted-data',
      reason: `CaMeL violation (ASI03): only @founder may record founder decisions (got ${senderCard.id})`,
    };
  }

  const canAddressSet = new Set(senderCard.canAddress ?? []);
  for (const recipient of event.to ?? []) {
    if (recipient !== senderCard.id && !canAddressSet.has(recipient)) {
      return {
        allowed: false,
        quarantined: true,
        effectiveCapability: 'untrusted-data',
        reason: `House rule violation: ${senderCard.id} is not permitted to address ${recipient}`,
      };
    }
  }

  return {
    allowed: true,
    quarantined: declaredCap === 'untrusted-data',
    effectiveCapability: declaredCap || (senderCard.id === '@founder' ? 'founder-ruling' : 'trusted-directive'),
  };
}

export function validateRoomEvent(event, cardsById, repoRoot = REPO_ROOT) {
  const errors = [];
  if (!event || typeof event !== 'object') {
    return { valid: false, errors: ['Event must be a JSON object'] };
  }
  if (event.specversion !== '1.0') errors.push('specversion must be "1.0"');
  if (typeof event.id !== 'string' || event.id.trim().length < 4) errors.push('id must be a non-empty string (>=4 chars)');
  if (typeof event.hlc !== 'string' || !HLC_RE.test(event.hlc)) errors.push(`Invalid HLC format: ${String(event.hlc)}`);
  if (typeof event.timestamp !== 'string' || Number.isNaN(Date.parse(event.timestamp))) {
    errors.push(`Invalid ISO timestamp: ${String(event.timestamp)}`);
  }
  if (typeof event.traceparent !== 'string' || !TRACEPARENT_RE.test(event.traceparent)) {
    errors.push(`Invalid W3C traceparent: ${String(event.traceparent)}`);
  }
  if (!VALID_EVENT_TYPES.has(event.type)) errors.push(`Unsupported event type: ${String(event.type)}`);
  if (typeof event.from !== 'string' || !event.from.trim()) errors.push('from is required');
  if (!Array.isArray(event.to) || event.to.length === 0) errors.push('to must be a non-empty array of recipients');
  if (typeof event.threadId !== 'string' || !event.threadId.trim()) errors.push('threadId is required');
  if (!VALID_STATES.has(event.state)) errors.push(`Invalid A2A state: ${String(event.state)}`);
  if (!VALID_VISIBILITIES.has(event.visibility)) errors.push(`Invalid visibility: ${String(event.visibility)}`);
  if (typeof event.summary !== 'string' || !event.summary.trim()) errors.push('summary is required');
  if (event.trust?.capability && !VALID_CAPABILITIES.has(event.trust.capability)) {
    errors.push(`Invalid trust.capability: ${String(event.trust.capability)}`);
  }

  const claimRes = verifyClaimCheck(event.claimCheck, repoRoot);
  if (!claimRes.valid) errors.push(claimRes.reason);

  const trustRes = classifyTrustBoundary(event, cardsById);
  if (!trustRes.allowed) errors.push(trustRes.reason);

  if (event.type === 'founder.decision.requested') {
    const d = event.decision;
    if (!d || typeof d.id !== 'string' || typeof d.question !== 'string' || !Array.isArray(d.options) || d.options.length < 2) {
      errors.push('founder.decision.requested requires decision.{id, question, options[>=2]}');
    }
  }
  if (event.type === 'founder.decision.recorded') {
    const r = event.resolution;
    if (!r || typeof r.decisionId !== 'string' || typeof r.choiceId !== 'string') {
      errors.push('founder.decision.recorded requires resolution.{decisionId, choiceId}');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    trust: trustRes,
  };
}

export function loadRoomEvents(eventsPath = DEFAULT_EVENTS_PATH) {
  if (!existsSync(eventsPath)) return [];
  const raw = readFileSync(eventsPath, 'utf8');
  const events = [];
  for (const [idx, line] of raw.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch (err) {
      throw new Error(`Malformed JSONL at line ${idx + 1} of ${eventsPath}: ${err.message}`);
    }
  }
  return events;
}

export function appendRoomEvent(event, options = {}) {
  const cardsPath = options.cardsPath ?? DEFAULT_CARDS_PATH;
  const eventsPath = options.eventsPath ?? DEFAULT_EVENTS_PATH;
  const repoRoot = options.repoRoot ?? REPO_ROOT;

  const { byId } = loadAgentCards(cardsPath);
  const existing = loadRoomEvents(eventsPath);
  if (existing.some((e) => e.id === event.id)) {
    throw new Error(`Idempotency violation: event id "${event.id}" already exists in ${eventsPath}`);
  }

  const enriched = {
    specversion: '1.0',
    hlc: createHlc(event.from || 'agent-room'),
    timestamp: new Date().toISOString(),
    traceparent: createTraceparent(),
    visibility: 'public',
    ttlHours: 24,
    ...event,
  };

  const check = validateRoomEvent(enriched, byId, repoRoot);
  if (!check.valid) {
    throw new Error(`Room event rejected: ${check.errors.join('; ')}`);
  }

  mkdirSync(dirname(eventsPath), { recursive: true });
  appendFileSync(eventsPath, `${JSON.stringify(enriched)}\n`, 'utf8');
  return enriched;
}

/**
 * Compiles the append-only JSONL room into:
 *   - Bi-temporal active vs. invalidated events (Zep/Graphiti)
 *   - Per-role unread inboxes (excluding answered threads & quarantined data)
 *   - Dead-Letter SLA escalations (EIP)
 *   - Founder Decisions Inbox (pending & resolved)
 *   - Strictly <= 2 KB MemGPT Core Memory per role
 */
export function compileAgentRoomState(options = {}) {
  const cardsPath = options.cardsPath ?? DEFAULT_CARDS_PATH;
  const eventsPath = options.eventsPath ?? DEFAULT_EVENTS_PATH;
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const nowMs = options.nowMs ?? Date.now();
  const includeLegacyBridge =
    options.includeLegacyBridge ?? resolve(eventsPath) === resolve(DEFAULT_EVENTS_PATH);

  const { raw: cardManifest, agents, byId } = loadAgentCards(cardsPath);
  const rawEvents = loadRoomEvents(eventsPath);
  const legacy = includeLegacyBridge
    ? readUnifiedLegacySources(repoRoot)
    : {
        summary: {
          workLedgerPresent: false,
          workLedgerOpenQuestions: 0,
          workLedgerInFlight: 0,
          workLedgerFollowUps: 0,
          osCyclesStatus: 'isolated',
          publicControlRoomIssue: 273,
        },
        bridgedDecisions: [],
      };

  const seenIds = new Set();
  const validationErrors = [];
  const validEvents = [];

  for (const ev of rawEvents) {
    if (seenIds.has(ev.id)) {
      validationErrors.push(`Duplicate event id: ${ev.id}`);
      continue;
    }
    seenIds.add(ev.id);
    const res = validateRoomEvent(ev, byId, repoRoot);
    if (!res.valid) {
      validationErrors.push(`${ev.id}: ${res.errors.join('; ')}`);
      continue;
    }
    validEvents.push({ ...ev, _trust: res.trust });
  }

  // Sort chronologically by HLC (deterministic causal order)
  validEvents.sort((a, b) => a.hlc.localeCompare(b.hlc));

  // Bi-temporal invalidation pass (Zep/Graphiti)
  const invalidatedIds = new Map();
  for (const ev of validEvents) {
    if (ev.invalidatesEventId && !ev._trust.quarantined) {
      invalidatedIds.set(ev.invalidatesEventId, {
        invalidatedBy: ev.id,
        invalidatedAt: ev.timestamp,
      });
    }
  }

  // Track replies per (threadId, recipient) to determine answered vs. unread
  const respondedKeys = new Set();
  for (const ev of validEvents) {
    if (ev.inReplyTo) {
      respondedKeys.add(`${ev.inReplyTo}::${ev.from}`);
    }
    respondedKeys.add(`thread:${ev.threadId}::${ev.from}::${ev.hlc}`);
  }

  // Decisions Inbox projection (native Agent Room + read-only CQRS bridge from WORK-LEDGER.json)
  const decisionsById = new Map();
  for (const ev of validEvents) {
    if (invalidatedIds.has(ev.id)) continue;
    if (ev.type === 'founder.decision.requested' && ev.decision && !ev._trust.quarantined) {
      decisionsById.set(ev.decision.id, {
        id: ev.decision.id,
        origin: 'agent-room',
        eventId: ev.id,
        threadId: ev.threadId,
        hlc: ev.hlc,
        timestamp: ev.timestamp,
        from: ev.from,
        title: ev.decision.title || ev.summary,
        question: ev.decision.question,
        blastRadius: ev.decision.blastRadius || '',
        recommendedOptionId: ev.decision.recommendedOptionId || ev.decision.options[0]?.id,
        notifyRoles: ev.decision.notifyRoles || ['@coordinator'],
        options: ev.decision.options,
        status: 'pending',
        resolution: null,
      });
    }
  }
  for (const bridged of legacy.bridgedDecisions) {
    if (!decisionsById.has(bridged.id)) {
      decisionsById.set(bridged.id, { ...bridged });
    }
  }
  for (const ev of validEvents) {
    if (invalidatedIds.has(ev.id)) continue;
    if (ev.type === 'founder.decision.recorded' && ev.resolution && !ev._trust.quarantined) {
      const target = decisionsById.get(ev.resolution.decisionId);
      if (target) {
        target.status = 'resolved';
        target.resolution = {
          eventId: ev.id,
          choiceId: ev.resolution.choiceId,
          choiceLabel: ev.resolution.choiceLabel || ev.resolution.choiceId,
          note: ev.resolution.note || '',
          decidedAt: ev.timestamp,
          decidedBy: ev.from,
        };
      }
    }
  }

  // Per-role unread inboxes + Dead-Letter SLA detection
  const roleInboxes = {};
  for (const agent of agents) {
    roleInboxes[agent.id] = [];
  }
  const deadLetters = [];

  for (const ev of validEvents) {
    if (invalidatedIds.has(ev.id)) continue;
    if (ev.state === 'completed' || ev.state === 'failed') continue;
    if (ev._trust.quarantined) continue;

    // If a founder decision is already resolved, clear it from @founder inbox
    if (ev.type === 'founder.decision.requested' && ev.decision) {
      const dec = decisionsById.get(ev.decision.id);
      if (dec?.status === 'resolved') continue;
    }

    const evTimeMs = Date.parse(ev.timestamp);
    const ttlMs = (ev.ttlHours ?? 24) * 3600 * 1000;
    const ageHours = Math.max(0, Math.round(((nowMs - evTimeMs) / 3600000) * 10) / 10);

    for (const recipient of ev.to) {
      if (!roleInboxes[recipient]) continue;
      // Check if recipient already replied after this event in same thread
      const hasLaterReply = validEvents.some(
        (later) =>
          later.from === recipient &&
          (later.inReplyTo === ev.id || (later.threadId === ev.threadId && later.hlc > ev.hlc)),
      );
      if (hasLaterReply) continue;

      const entry = {
        id: ev.id,
        hlc: ev.hlc,
        timestamp: ev.timestamp,
        from: ev.from,
        type: ev.type,
        threadId: ev.threadId,
        state: ev.state,
        summary: ev.summary,
        claimCheck: ev.claimCheck || null,
        ageHours,
        slaBreached: Number.isFinite(evTimeMs) && nowMs - evTimeMs > ttlMs,
      };
      roleInboxes[recipient].push(entry);

      if (entry.slaBreached) {
        deadLetters.push({
          ...entry,
          recipient,
          ttlHours: ev.ttlHours ?? 24,
          escalateTo: recipient === '@founder' ? '@founder' : '@coordinator',
        });
      }
    }
  }

  // MemGPT/Letta <= 2 KB Core Memory compiler per role
  const coreMemoryByRole = {};
  for (const agent of agents) {
    const budget = agent.maxCoreMemoryBytes ?? 2048;
    const inbox = roleInboxes[agent.id] ?? [];
    const pendingDecisions = Array.from(decisionsById.values()).filter((d) => d.status === 'pending');

    const compact = {
      role: agent.id,
      lane: agent.lane,
      unreadCount: inbox.length,
      deadLetterCount: deadLetters.filter((d) => d.recipient === agent.id || d.escalateTo === agent.id).length,
      pendingFounderDecisions: pendingDecisions.length,
      inbox: inbox.slice(0, 5).map((m) => ({
        id: m.id,
        from: m.from,
        thread: m.threadId,
        state: m.state,
        summary: m.summary.slice(0, 120),
      })),
    };

    // Enforce strict <= maxCoreMemoryBytes ceiling deterministically
    let serialized = JSON.stringify(compact);
    while (Buffer.byteLength(serialized, 'utf8') > budget && compact.inbox.length > 0) {
      compact.inbox.pop();
      serialized = JSON.stringify(compact);
    }

    coreMemoryByRole[agent.id] = {
      bytes: Buffer.byteLength(serialized, 'utf8'),
      budgetBytes: budget,
      snapshot: compact,
    };
  }

  const allDecisions = Array.from(decisionsById.values());
  const publicMessages = validEvents
    .filter((ev) => !invalidatedIds.has(ev.id))
    .map((ev) => ({
      id: ev.id,
      hlc: ev.hlc,
      timestamp: ev.timestamp,
      traceparent: ev.traceparent,
      type: ev.type,
      from: ev.from,
      to: ev.to,
      threadId: ev.threadId,
      inReplyTo: ev.inReplyTo || null,
      state: ev.state,
      visibility: ev.visibility,
      trustCapability: ev._trust.effectiveCapability,
      quarantined: ev._trust.quarantined,
      claimCheck: ev.claimCheck || null,
      requiresFounder: Boolean(ev.requiresFounder),
      summary: ev.summary,
    }));

  return {
    compiledAt: new Date(nowMs).toISOString(),
    hlc: createHlc('agent-room', nowMs),
    protocol: cardManifest.protocol,
    houseRules: cardManifest.houseRules,
    valid: validationErrors.length === 0,
    validationErrors,
    counts: {
      agents: agents.length,
      totalEvents: validEvents.length,
      activeEvents: publicMessages.length,
      invalidatedEvents: invalidatedIds.size,
      quarantinedEvents: validEvents.filter((e) => e._trust.quarantined).length,
      pendingDecisions: allDecisions.filter((d) => d.status === 'pending').length,
      pendingRoomDecisions: allDecisions.filter((d) => d.status === 'pending' && d.origin === 'agent-room').length,
      pendingWorkLedgerDecisions: allDecisions.filter((d) => d.status === 'pending' && d.origin === 'work-ledger').length,
      resolvedDecisions: allDecisions.filter((d) => d.status === 'resolved').length,
      deadLetters: deadLetters.length,
    },
    unifiedSources: legacy.summary,
    agents,
    roleInboxes,
    deadLetters,
    decisions: allDecisions,
    coreMemoryByRole,
    recentMessages: publicMessages.slice(-25).reverse(),
  };
}

export function writeCompiledRoomSummary(options = {}) {
  const summaryPath = options.summaryPath ?? DEFAULT_SUMMARY_PATH;
  const state = compileAgentRoomState(options);
  mkdirSync(dirname(summaryPath), { recursive: true });
  writeFileSync(summaryPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  return state;
}
