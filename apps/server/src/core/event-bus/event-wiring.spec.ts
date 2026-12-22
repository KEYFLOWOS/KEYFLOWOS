/**
 * No NEW listener may be added with nothing to trigger it.
 *
 * A listener with no emitter is an automation the product offers and never
 * performs. The handler is written, typed and often unit-tested; the event
 * simply never arrives. Nothing throws, nothing logs, and the feature is
 * "shipped". It is the silent-zero failure again, one layer up from the
 * statement sweep.
 *
 * TEN REMAIN, down from eleven. They are listed below rather than fixed in one
 * go, because each is a product decision — emit the event, or delete the
 * listener and stop advertising the automation — and making ten of those is not
 * the same task as stopping the eleventh from appearing.
 *
 * crm.deal.won was the first removed: both win paths in crm-deals.service now
 * emit it, so a customer who has bought stops being chased by the sequence
 * that was selling to them.
 *
 * WHY THE COUNT IS NOT THE ONE ANYONE QUOTED BEFORE
 * -------------------------------------------------
 * Three different sweeps of this codebase produced three different numbers,
 * all wrong, in both directions:
 *
 *   30  a grep for emit('x.y') — missed this.emitEvent(id, 'x.y', row) and
 *       emit(`content_request.${status}`), so it condemned working listeners
 *   16  required the callee to say "emit" — missed the local wrapper
 *         const queue = (name, p) => ... this.events.emit(name, p)
 *       and so condemned invoice.sent, which is how EVERY invoice is sent
 *    2  counted any mention at all as proof, so a listener whose @OnEvent had
 *       a second argument slipped past the strip and proved ITSELF alive
 *
 * A false death is worse than a missed one: it sends someone to "fix" working
 * code, and the fix is a duplicate emit. So the analyser reports UNVERIFIED
 * separately and only calls an event dead when its name appears NOWHERE in the
 * codebase except the @OnEvent waiting for it. That is the one claim static
 * analysis can make safely here, because absence of the string really does
 * imply absence of the emit.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyseEventWiring } from '../../../scripts/event-wiring';

/**
 * Listeners known to have no emitter.
 * Burned from 10 -> 0 in LC-D56 Wave 2C: storelink-adapter now binds the live
 * `store_order.created` event, and the 9 unemitted phantom @OnEvent decorators
 * were removed while preserving their public methods.
 *
 * This list may SHRINK — now at 0, it must never grow.
 */
const KNOWN_DEAD: string[] = [];

/**
 * Mentioned in the codebase but not inside anything the analyser recognises as
 * an emit. Not necessarily dead — possibly a wrapper shape not modelled — so
 * these are reported and NOT failed. Worth a human pass.
 */
const KNOWN_UNVERIFIED = ['recurring_invoice.deleted', 'relationship_health.changed'];

/**
 * RR-DEAD-EVENT-CENSUS (2026-12-19 baseline: 71 publish-only events):
 * Events emitted via EventEmitter2 with neither an @OnEvent listener nor a
 * forwarding pattern in EventEmitterFlowBridgeService.
 *
 * Shrink-only: adding a new publish-only event fails CI; wiring a listener or
 * bridge pattern for an event below requires removing it here so the list
 * never outlives the problem.
 */
const KNOWN_PUBLISH_ONLY: Readonly<Record<string, string>> = {
  'action.failed': 'unreviewed 2026-12-19',
  'action.undone': 'unreviewed 2026-12-19',
  'agent.message': 'unreviewed 2026-12-19',
  'agent.state_changed': 'unreviewed 2026-12-19',
  'approval.auto_approved': 'unreviewed 2026-12-19',
  'approval.cancelled': 'unreviewed 2026-12-19',
  'approval.created': 'unreviewed 2026-12-19',
  'approval.delegated': 'unreviewed 2026-12-19',
  'approval.escalated': 'unreviewed 2026-12-19',
  'asset.created': 'unreviewed 2026-12-19',
  'asset.deleted': 'unreviewed 2026-12-19',
  'asset.tagged': 'unreviewed 2026-12-19',
  'asset.updated': 'unreviewed 2026-12-19',
  'asset.used': 'unreviewed 2026-12-19',
  'briefing.generated': 'unreviewed 2026-12-19',
  'capability.profile.changed':
    'ATLAS-E6 (#704): emitted after a capability profile commit for consumers that later slices add; publish-only by owner ruling 2026-12-22 (LC-D68c), no listener yet',
  'connector.smoke_tested': 'unreviewed 2026-12-19',
  'connector.tested': 'unreviewed 2026-12-19',
  'content_calendar.gap_detected': 'unreviewed 2026-12-19',
  'conversation.handled': 'unreviewed 2026-12-19',
  'conversation.message_received': 'unreviewed 2026-12-19',
  'conversation.thread_created': 'unreviewed 2026-12-19',
  'cortex.monitor.created': 'unreviewed 2026-12-19',
  'cortex.monitor.manual_run': 'unreviewed 2026-12-19',
  'cortex.monitor.toggled': 'unreviewed 2026-12-19',
  'cortex.monitor.updated': 'unreviewed 2026-12-19',
  'crm.contact_insight.recomputed': 'unreviewed 2026-12-19',
  'crm.conversation.analyzed': 'unreviewed 2026-12-19',
  'delegation_loop.approval_required': 'unreviewed 2026-12-19',
  'delegation_loop.blocked': 'unreviewed 2026-12-19',
  'delegation_loop.completed': 'unreviewed 2026-12-19',
  'delegation_loop.failed': 'unreviewed 2026-12-19',
  'delegation_loop.started': 'unreviewed 2026-12-19',
  'delegation_loop.trust_degraded': 'unreviewed 2026-12-19',
  'delegation_loop.trust_elevated': 'unreviewed 2026-12-19',
  'feedback.correction_proposed': 'unreviewed 2026-12-19',
  'goal.achieved': 'unreviewed 2026-12-19',
  'goal.created': 'unreviewed 2026-12-19',
  'goal.deleted': 'unreviewed 2026-12-19',
  'goal.updated': 'unreviewed 2026-12-19',
  'governance.authority_matrix.updated': 'unreviewed 2026-12-19',
  'governance.privacy.consent_granted': 'unreviewed 2026-12-19',
  'governance.privacy.consent_revoked': 'unreviewed 2026-12-19',
  'governance.privacy.kill_switch_activated': 'unreviewed 2026-12-19',
  'governance.privacy.kill_switch_deactivated': 'unreviewed 2026-12-19',
  'governance.privacy.tier_updated': 'unreviewed 2026-12-19',
  'graph.cache_invalidated': 'unreviewed 2026-12-19',
  'journey.started': 'unreviewed 2026-12-19',
  'key.chat.completed': 'unreviewed 2026-12-19',
  'key.cortex.approval.required': 'unreviewed 2026-12-19',
  'key.cortex.batch.completed': 'unreviewed 2026-12-19',
  'key.cortex.batch.started': 'unreviewed 2026-12-19',
  'key.cortex.execution.rollback': 'unreviewed 2026-12-19',
  'key.cortex.execution.started': 'unreviewed 2026-12-19',
  'key.genome.signal_merged': 'unreviewed 2026-12-19',
  'manager.alert_detected': 'unreviewed 2026-12-19',
  'manager.chase_notice': 'unreviewed 2026-12-19',
  'manager.overload_detected': 'unreviewed 2026-12-19',
  'manager.task_rebalanced': 'unreviewed 2026-12-19',
  'memory.stored': 'unreviewed 2026-12-19',
  'notification.send': 'unreviewed 2026-12-19',
  'pattern.detected': 'unreviewed 2026-12-19',
  'plan.executed': 'unreviewed 2026-12-19',
  'plan.replan_required': 'unreviewed 2026-12-19',
  'plan.stalled': 'unreviewed 2026-12-19',
  'plan.step_proposed': 'unreviewed 2026-12-19',
  'role.action_executed': 'unreviewed 2026-12-19',
  'seo.sync_completed': 'unreviewed 2026-12-19',
  'shopify.customers_synced': 'unreviewed 2026-12-19',
  'shopify.orders_synced': 'unreviewed 2026-12-19',
  'shopify.products_synced': 'unreviewed 2026-12-19',
  'social_post.published': 'unreviewed 2026-12-19',
};

describe('every listener has something that can trigger it', () => {
  const wiring = analyseEventWiring();

  it('adds no new listener with no emitter', () => {
    const unexpected = wiring.dead.filter((e) => !KNOWN_DEAD.includes(e));

    expect(
      unexpected,
      'A new @OnEvent was added for an event nothing emits. The handler will ' +
        'never run and nothing will report that. Emit the event, or do not ' +
        'advertise the automation.',
    ).toEqual([]);
  });

  it('every @OnEvent resolves to an event name the analyser can read', () => {
    // The blind spot that let a dead listener through.
    //
    // The listener scan matched `@OnEvent(` followed by a QUOTE, so
    // `@OnEvent(WORK_OBLIGATION_RAISED)` was not judged live — it was never
    // seen as a listener at all, and this file passed by measuring nothing.
    // Same shape as the honesty sweep that could not see a braceless handler
    // and the tenant gate that could not see an unscoped model: the check was
    // fine, its input was short.
    //
    // Constants are resolved now. One that CANNOT be resolved lands here rather
    // than being dropped, so the next unreadable form fails loudly instead of
    // silently shrinking what the gate covers.
    expect(
      wiring.unresolvedListeners,
      'These @OnEvent decorators name something this analyser cannot resolve to ' +
        'an event string, so their events are invisible to the dead-listener ' +
        'check and could never be reported. Declare the name as an exported ' +
        'string const (the @keyflow/shared pattern), or teach event-wiring.ts ' +
        'to read this form — do not leave it unseen.',
    ).toEqual([]);
  });

  it('the known-dead list does not outlive the problem', () => {
    // If an event here starts being emitted, the entry is stale and the next
    // person reads it as a live defect. Shrinking this list is progress and
    // must be recorded.
    const fixed = KNOWN_DEAD.filter((e) => !wiring.dead.includes(e));

    expect(
      fixed,
      'These are now emitted — remove them from KNOWN_DEAD so the list keeps ' +
        'meaning what it says.',
    ).toEqual([]);
  });

  it('reports what it could not verify rather than guessing', () => {
    // The category exists so the analyser never has to choose between a false
    // accusation and silence.
    const surprises = wiring.unverified.filter((e) => !KNOWN_UNVERIFIED.includes(e));
    expect(surprises, 'a new unverifiable listener appeared — look at it by hand').toEqual([]);
  });

  it('resolves the wrapper and template emit shapes, not just the literal one', () => {
    // Guards the analyser itself. Each of these is emitted through a shape a
    // naive sweep misses, and each was wrongly condemned by an earlier version:
    //
    //   invoice.sent               const queue = (name, p) => ...emit(name, p)
    //   content_request.submitted  emitEvent(id, `content_request.${status}`)
    //   purchaseOrder.received     a plain emit 1000 lines from the listener
    //
    // If this test fails, the analyser has regressed and its dead-list is
    // about to accuse working code.
    const resolved = new Set([...wiring.live, ...wiring.dynamic.map((d) => d.event)]);
    for (const event of ['invoice.sent', 'invoice.void', 'content_request.submitted', 'purchaseOrder.received']) {
      expect(resolved.has(event), `${event} is emitted, but the analyser lost it`).toBe(true);
    }
  });

  it('a listener never counts as its own emitter (synthetic trailing-arg negative control)', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-event-wiring-canary-'));
    try {
      fs.writeFileSync(
        path.join(tmp, 'canary.listener.ts'),
        `
          import { OnEvent } from '@nestjs/event-emitter';
          export class CanaryListener {
            @OnEvent('synthetic.canary', { async: true })
            async onCanary() {}
          }
        `,
      );
      const res = analyseEventWiring(tmp);
      expect(res.dead).toContain('synthetic.canary');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('adds no new event with nothing to consume it (RR-DEAD-EVENT-CENSUS)', () => {
    const unexpected = wiring.publishOnly.filter((e) => !Object.hasOwn(KNOWN_PUBLISH_ONLY, e));
    expect(
      unexpected,
      'A new publish-only event was emitted with neither an @OnEvent listener ' +
        'nor a forwarding pattern in EventEmitterFlowBridgeService. Wire a ' +
        'consumer or register it intentionally with a reason in KNOWN_PUBLISH_ONLY.',
    ).toEqual([]);
  });

  it('the known-publish-only list does not outlive the problem (RR-DEAD-EVENT-CENSUS)', () => {
    const stale = Object.keys(KNOWN_PUBLISH_ONLY).filter((e) => !wiring.publishOnly.includes(e));
    expect(
      stale,
      'These events are now listened/bridged or no longer emitted — remove them ' +
        'from KNOWN_PUBLISH_ONLY so the publish-only ratchet keeps shrinking.',
    ).toEqual([]);
  });

  it('publish-only negative controls: unheard emit fails, flow-bridge pattern passes as BRIDGED (RR-DEAD-EVENT-CENSUS)', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-event-publish-canary-'));
    try {
      fs.writeFileSync(
        path.join(tmp, 'publisher.service.ts'),
        `
          export class FixturePublisher {
            constructor(private readonly events: { emit: (name: string, payload: unknown) => void }) {}
            run() {
              this.events.emit('rr.fixture.unheard', { ok: true });
              this.events.emit('invoice.fixture_bridged', { ok: true });
              this.events.emit('rr.fixture.listened', { ok: true });
            }
          }
        `,
      );
      fs.writeFileSync(
        path.join(tmp, 'consumer.listener.ts'),
        `
          import { OnEvent } from '@nestjs/event-emitter';
          export class FixtureConsumer {
            @OnEvent('rr.fixture.listened')
            onListened() {}
          }
        `,
      );
      const res = analyseEventWiring(tmp);
      expect(res.publishOnly).toContain('rr.fixture.unheard');
      expect(res.publishOnly).not.toContain('invoice.fixture_bridged');
      expect(res.bridgedEmits).toContain('invoice.fixture_bridged');
      expect(res.listenedEmits).toContain('rr.fixture.listened');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
