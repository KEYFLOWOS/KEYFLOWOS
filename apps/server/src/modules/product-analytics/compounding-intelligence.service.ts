import { createHash } from 'node:crypto';
import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import { FRICTION_EVENT_NAMES, sanitizeTelemetryText } from './friction-ledger.service';

export type ProposalKind = 'learned_preference' | 'workflow_automation';

export interface CompoundingProposal {
  id: string;
  kind: ProposalKind;
  businessId: string;
  title: string;
  description: string;
  proposedRule: string;
  evidenceCount: number;
  confidence: number;
  sourceSignalIds: string[];
  module: string;
  steps?: string[];
  detectedAt: string;
}

export interface WorkflowSequenceCandidate {
  steps: string[];
  occurrences: number;
  distinctSessions: number;
  module: string;
  sampleEventIds: string[];
}

export interface PreferencePatternCandidate {
  preferenceKey: string;
  label: string;
  proposedRule: string;
  evidenceCount: number;
  sourceSignalIds: string[];
  module: string;
}

const PREFERENCE_MIN_EVIDENCE = 3;
const WORKFLOW_MIN_OCCURRENCES = 3;
const SESSION_WINDOW_MS = 10 * 60 * 1000;

const PASSIVE_EVENTS = new Set([
  'page.viewed',
  'route.changed',
  'heartbeat',
  'session.started',
]);

/**
 * Deterministically extract an atomic procedural preference key from an edit
 * diff, user correction, or feedback note. Zero LLM latency or cost.
 */
export function extractAtomicPreference(text: string): { key: string; label: string; rule: string } | null {
  const clean = sanitizeTelemetryText(text, 400).trim();
  if (clean.length < 4) return null;

  const lower = clean.toLowerCase();

  // Currency preference (e.g., "use TTD", "quote in USD", "switch to EUR")
  const currencyMatch = clean.match(/\b(TTD|USD|EUR|GBP|CAD|JMD|BBD|XCD)\b/i);
  if (currencyMatch && /\b(currency|quote|invoice|price|use|default|switch|prefer)\b/i.test(lower)) {
    const code = currencyMatch[1].toUpperCase();
    return {
      key: `currency_default:${code}`,
      label: `Default currency: ${code}`,
      rule: `Default quotes, invoices, and monetary drafts to ${code} unless the client specifies otherwise.`,
    };
  }

  // Tax / VAT preference (e.g., "12.5% VAT", "add 15% tax")
  const taxMatch = clean.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(vat|tax|gst|hst)\b/i);
  if (taxMatch) {
    const rate = taxMatch[1];
    const taxName = taxMatch[2].toUpperCase();
    return {
      key: `tax_default:${taxName}:${rate}`,
      label: `Default ${taxName} rate: ${rate}%`,
      rule: `Apply ${rate}% ${taxName} by default when drafting quotes and invoices.`,
    };
  }

  // Response length / conciseness preference
  if (/\b(shorter|too long|more concise|brief|bullet points|keep it short)\b/i.test(lower)) {
    return {
      key: 'style:concise_bullets',
      label: 'Concise bullet-point style',
      rule: 'Keep KEY responses and client drafts concise, leading with bullet points and action items.',
    };
  }

  // Tone preference
  if (/\b(more formal|professional tone|less casual)\b/i.test(lower)) {
    return {
      key: 'tone:formal_professional',
      label: 'Formal professional tone',
      rule: 'Use a formal, executive-ready tone in client messages and proposals.',
    };
  }
  if (/\b(more casual|warmer|friendly tone|less stiff)\b/i.test(lower)) {
    return {
      key: 'tone:warm_friendly',
      label: 'Warm conversational tone',
      rule: 'Use a warm, approachable tone in client communications.',
    };
  }

  // Explicit "always / never" directive
  const directiveMatch = clean.match(/\b(always|never)\s+([^.!?\n]{8,120})/i);
  if (directiveMatch) {
    const verb = directiveMatch[1].toLowerCase();
    const clause = directiveMatch[2].trim();
    const hash = createHash('sha256').update(`${verb}:${clause.toLowerCase()}`).digest('hex').slice(0, 8);
    return {
      key: `directive:${verb}:${hash}`,
      label: `${verb === 'always' ? 'Always' : 'Never'} ${clause.slice(0, 48)}`,
      rule: `${verb === 'always' ? 'Always' : 'Never'} ${clause}.`,
    };
  }

  return null;
}

/**
 * Pure N-gram sequence miner over chronologically sorted ProductEvents.
 * Finds repeated 2-step and 3-step manual workflows inside 10-minute windows.
 */
export function mineRepeatedWorkflows(
  events: Array<{
    id: string;
    sessionId?: string | null;
    userId?: string | null;
    eventName: string;
    module?: string | null;
    occurredAt: Date;
  }>,
  minOccurrences = WORKFLOW_MIN_OCCURRENCES,
): WorkflowSequenceCandidate[] {
  const actionable = events
    .filter((e) => !FRICTION_EVENT_NAMES.has(e.eventName) && !PASSIVE_EVENTS.has(e.eventName))
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  // Partition into contiguous active windows per actor/session
  const streams = new Map<string, typeof actionable>();
  for (const ev of actionable) {
    const actor = ev.sessionId ?? ev.userId ?? 'default';
    const list = streams.get(actor) ?? [];
    list.push(ev);
    streams.set(actor, list);
  }

  const sequences = new Map<
    string,
    {
      steps: string[];
      occurrences: number;
      sessions: Set<string>;
      module: string;
      sampleEventIds: string[];
    }
  >();

  for (const [actorKey, list] of streams.entries()) {
    // Split actor stream into 10-min bursts
    const bursts: Array<typeof actionable> = [];
    let current: typeof actionable = [];
    for (const ev of list) {
      if (
        current.length > 0 &&
        ev.occurredAt.getTime() - current[current.length - 1].occurredAt.getTime() > SESSION_WINDOW_MS
      ) {
        bursts.push(current);
        current = [];
      }
      // Collapse consecutive duplicate event names (e.g. double clicks)
      if (current.length === 0 || current[current.length - 1].eventName !== ev.eventName) {
        current.push(ev);
      }
    }
    if (current.length > 0) bursts.push(current);

    for (let burstIdx = 0; burstIdx < bursts.length; burstIdx++) {
      const burst = bursts[burstIdx];
      const sessionToken = `${actorKey}#${burstIdx}`;
      const seenInBurst = new Set<string>();

      for (const n of [3, 2]) {
        for (let i = 0; i <= burst.length - n; i++) {
          const slice = burst.slice(i, i + n);
          const steps = slice.map((s) => s.eventName);
          // Require at least 2 distinct step names
          if (new Set(steps).size < 2) continue;
          const key = steps.join(' -> ');
          if (seenInBurst.has(key)) continue;
          seenInBurst.add(key);

          const entry = sequences.get(key) ?? {
            steps,
            occurrences: 0,
            sessions: new Set<string>(),
            module: slice[0].module ?? 'workflow',
            sampleEventIds: [],
          };
          entry.occurrences += 1;
          entry.sessions.add(sessionToken);
          if (entry.sampleEventIds.length < 6) {
            entry.sampleEventIds.push(slice[0].id);
          }
          sequences.set(key, entry);
        }
      }
    }
  }

  // Filter & suppress 2-grams strictly subsumed by a qualifying 3-gram of equal frequency
  const qualifying = Array.from(sequences.values()).filter(
    (s) => s.occurrences >= minOccurrences,
  );
  const threeGrams = qualifying.filter((s) => s.steps.length === 3);

  const filtered = qualifying.filter((cand) => {
    if (cand.steps.length === 3) return true;
    const subKey = cand.steps.join(' -> ');
    const subsumed = threeGrams.some(
      (tg) => tg.steps.join(' -> ').includes(subKey) && tg.occurrences >= cand.occurrences,
    );
    return !subsumed;
  });

  return filtered
    .map((s) => ({
      steps: s.steps,
      occurrences: s.occurrences,
      distinctSessions: s.sessions.size,
      module: s.module,
      sampleEventIds: s.sampleEventIds,
    }))
    .sort((a, b) => b.occurrences - a.occurrences || b.steps.length - a.steps.length);
}

@Injectable()
export class CompoundingIntelligenceService {
  private readonly logger = new Logger(CompoundingIntelligenceService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async listProposals(businessId: string, windowDays = 30): Promise<CompoundingProposal[]> {
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const [aiSignals, productEvents, existingConstraints] = await Promise.all([
      this.prisma.client.aiQualitySignal.findMany({
        where: {
          businessId,
          createdAt: { gte: since },
          signalType: { in: ['edit_diff', 'conversational_correction', 'wrong', 'unhelpful'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 400,
      }),
      this.prisma.client.productEvent.findMany({
        where: { businessId, occurredAt: { gte: since } },
        orderBy: { occurredAt: 'asc' },
        take: 1500,
      }),
      this.prisma.client.valueConstraint.findMany({
        where: {
          businessId,
          source: { in: ['compounding_approved', 'compounding_dismissed'] },
        },
        select: { valueKey: true, source: true },
      }),
    ]);

    const decidedKeys = new Set(existingConstraints.map((c) => c.valueKey));
    const proposals: CompoundingProposal[] = [];

    // 1. Mine recurring preferences from edit_diffs & corrections
    const prefBuckets = new Map<string, PreferencePatternCandidate>();
    for (const sig of aiSignals) {
      const ctx = (sig.context && typeof sig.context === 'object' ? sig.context : {}) as Record<string, unknown>;
      const textSources = [
        sig.comment,
        typeof ctx.expectedCorrection === 'string' ? ctx.expectedCorrection : null,
        typeof ctx.editedText === 'string' ? ctx.editedText : null,
        typeof ctx.correction === 'string' ? ctx.correction : null,
      ].filter((t): t is string => Boolean(t && t.trim().length > 0));

      for (const text of textSources) {
        const extracted = extractAtomicPreference(text);
        if (!extracted) continue;
        if (decidedKeys.has(extracted.key)) continue;

        const bucket = prefBuckets.get(extracted.key) ?? {
          preferenceKey: extracted.key,
          label: extracted.label,
          proposedRule: extracted.rule,
          evidenceCount: 0,
          sourceSignalIds: [],
          module: sig.module ?? 'key',
        };
        bucket.evidenceCount += 1;
        if (bucket.sourceSignalIds.length < 10) {
          bucket.sourceSignalIds.push(sig.id);
        }
        prefBuckets.set(extracted.key, bucket);
        break;
      }
    }

    const nowIso = new Date().toISOString();
    for (const bucket of prefBuckets.values()) {
      if (bucket.evidenceCount < PREFERENCE_MIN_EVIDENCE) continue;
      proposals.push({
        id: `pref:${bucket.preferenceKey}`,
        kind: 'learned_preference',
        businessId,
        title: `Save learned preference: ${bucket.label}`,
        description: `Observed ${bucket.evidenceCount} times across your recent edits and corrections. Approving saves this to your Business Genome defaults so KEY applies it automatically.`,
        proposedRule: bucket.proposedRule,
        evidenceCount: bucket.evidenceCount,
        confidence: Math.min(0.95, 0.55 + bucket.evidenceCount * 0.08),
        sourceSignalIds: bucket.sourceSignalIds,
        module: bucket.module,
        detectedAt: nowIso,
      });
    }

    // 2. Mine repeated manual workflows from ProductEvents
    const workflows = mineRepeatedWorkflows(productEvents, WORKFLOW_MIN_OCCURRENCES);
    for (const wf of workflows.slice(0, 10)) {
      const wfKey = `workflow:${wf.steps.join('>')}`;
      if (decidedKeys.has(wfKey)) continue;
      const readableSteps = wf.steps.join(' → ');
      proposals.push({
        id: wfKey,
        kind: 'workflow_automation',
        businessId,
        title: `Automate repeated flow (${wf.occurrences}×)`,
        description: `You manually ran "${readableSteps}" ${wf.occurrences} times across ${wf.distinctSessions} sessions. Turn this into a 1-click Autopilot rule?`,
        proposedRule: `When ${wf.steps[0]} occurs, suggest or run ${wf.steps.slice(1).join(' then ')}.`,
        evidenceCount: wf.occurrences,
        confidence: Math.min(0.92, 0.5 + wf.occurrences * 0.08),
        sourceSignalIds: wf.sampleEventIds,
        module: wf.module,
        steps: wf.steps,
        detectedAt: nowIso,
      });
    }

    return proposals.sort((a, b) => b.evidenceCount - a.evidenceCount || b.confidence - a.confidence);
  }

  async approveProposal(
    businessId: string,
    proposalId: string,
    options?: { userId?: string; editedRule?: string },
  ) {
    const valueKey = proposalId.startsWith('pref:') ? proposalId.slice(5) : proposalId;
    const ruleText = sanitizeTelemetryText(
      options?.editedRule?.trim() || `Approved compounding rule: ${valueKey}`,
      500,
    );

    const saved = await this.prisma.client.valueConstraint.upsert({
      where: {
        businessId_valueKey_source: {
          businessId,
          valueKey,
          source: 'compounding_approved',
        },
      },
      update: {
        weight: 0.9,
        evidenceCount: { increment: 1 },
        examples: [ruleText] as Prisma.InputJsonValue,
      },
      create: {
        businessId,
        valueKey,
        source: 'compounding_approved',
        weight: 0.9,
        evidenceCount: 3,
        examples: [ruleText] as Prisma.InputJsonValue,
      },
    });

    this.events?.emit('compounding.proposal.approved', {
      businessId,
      userId: options?.userId,
      proposalId,
      valueKey,
      ruleText,
    });

    return { status: 'approved', valueConstraintId: saved.id, valueKey, ruleText };
  }

  async dismissProposal(businessId: string, proposalId: string, userId?: string) {
    const valueKey = proposalId.startsWith('pref:') ? proposalId.slice(5) : proposalId;

    await this.prisma.client.valueConstraint.upsert({
      where: {
        businessId_valueKey_source: {
          businessId,
          valueKey,
          source: 'compounding_dismissed',
        },
      },
      update: {
        weight: 0,
        evidenceCount: { increment: 1 },
      },
      create: {
        businessId,
        valueKey,
        source: 'compounding_dismissed',
        weight: 0,
        evidenceCount: 1,
        examples: ['dismissed_by_user'] as Prisma.InputJsonValue,
      },
    });

    this.events?.emit('compounding.proposal.dismissed', {
      businessId,
      userId,
      proposalId,
      valueKey,
    });

    return { status: 'dismissed', valueKey };
  }

  /**
   * Downstream business-outcome attribution: closes the loop between KEY
   * recommendations and verified real-world revenue/booking outcomes so
   * learning isn't purely based on clicks (anti-sycophancy guardrail).
   */
  @OnEvent('invoice.paid')
  async onInvoicePaid(payload: { businessId?: string; invoiceId?: string; amount?: number }) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.attributeBusinessOutcome(payload.businessId!, 'finance', 'invoice_paid', 0.95, payload.invoiceId),
    );
  }

  @OnEvent('booking.completed')
  async onBookingCompleted(payload: { businessId?: string; bookingId?: string }) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.attributeBusinessOutcome(payload.businessId!, 'bookings', 'booking_completed', 0.85, payload.bookingId),
    );
  }

  @OnEvent('quote.accepted')
  async onQuoteAccepted(payload: { businessId?: string; quoteId?: string }) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.attributeBusinessOutcome(payload.businessId!, 'commerce', 'quote_accepted', 0.9, payload.quoteId),
    );
  }

  /**
   * Wire 5: Automatically mirror structural domain mutations (e.g. `invoice.create`,
   * `contact.create`, `booking.create`) into `ProductEvent` so the N-gram Manual
   * Workflow Miner discovers repeated multi-step workflows across every module
   * without per-page manual instrumentation. Zero PII/request bodies stored.
   */
  @OnEvent('business_event.created')
  async onBusinessEventCreated(payload: {
    businessId?: string;
    actorId?: string | null;
    userId?: string | null;
    eventType?: string;
    subjectType?: string;
    subjectId?: string;
    action?: string;
    source?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    if (!payload?.businessId) return;
    const route = typeof payload.metadata?.route === 'string' ? payload.metadata.route : '';
    if (route.includes('analytics/businesses')) return;

    const subjectType = (payload.subjectType ?? '').trim();
    const action = (payload.action ?? '').trim().toLowerCase();
    const eventName =
      subjectType && action
        ? `${subjectType}.${action}`
        : (payload.eventType ?? '').trim().toLowerCase();
    if (!eventName || !/^[a-z][a-z0-9_.-]{2,64}$/i.test(eventName)) return;
    if (eventName.startsWith('unknown.')) return;

    const userId = payload.userId ?? payload.actorId ?? null;
    try {
      await runForTenant(payload.businessId, () =>
        this.prisma.client.productEvent.create({
          data: {
            businessId: payload.businessId!,
            userId,
            sessionId: userId ? `actor_${userId}` : null,
            eventName: eventName.toLowerCase(),
            module: (subjectType || 'app').toLowerCase(),
            entityType: subjectType || null,
            entityId: payload.subjectId && payload.subjectId !== 'unknown' ? payload.subjectId : null,
            properties: {
              source: payload.source ?? 'business_event_bridge',
            },
          },
        }),
      );
    } catch (err) {
      this.logger.debug(
        `[onBusinessEventCreated] Skipped mirror (${eventName}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async attributeBusinessOutcome(
    businessId: string,
    domain: string,
    outcomeLabel: string,
    impactScore: number,
    entityId?: string,
  ): Promise<{ attributedCount: number }> {
    const lookback = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    try {
      const candidates = await this.prisma.client.genomeRecommendationOutcome.findMany({
        where: {
          businessId,
          domain,
          observedAt: null,
          createdAt: { gte: lookback },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      });

      if (candidates.length === 0) return { attributedCount: 0 };

      const observedAt = new Date();
      await Promise.all(
        candidates.map((row) =>
          this.prisma.client.genomeRecommendationOutcome.update({
            where: { id: row.id },
            data: {
              observedAt,
              impactScore,
              impactEvidence: [
                ...(Array.isArray(row.impactEvidence) ? (row.impactEvidence as string[]) : []),
                `verified_outcome:${outcomeLabel}${entityId ? `:${entityId}` : ''}`,
              ],
            },
          }),
        ),
      );

      this.events?.emit('genome.outcome.attributed', {
        businessId,
        domain,
        outcomeLabel,
        impactScore,
        attributedCount: candidates.length,
      });

      return { attributedCount: candidates.length };
    } catch (err) {
      this.logger.warn(
        `[attributeBusinessOutcome] Skipped (${outcomeLabel}): ${err instanceof Error ? err.message : String(err)}`,
      );
      return { attributedCount: 0 };
    }
  }

  requestShadowReplaySweep(businessId: string): {
    triggered: boolean;
    businessId: string;
    requestedAt: string;
  } {
    const requestedAt = new Date().toISOString();
    this.events?.emit('compounding.shadow_replay.requested', {
      businessId,
      requestedAt,
    });
    return { triggered: true, businessId, requestedAt };
  }
}
