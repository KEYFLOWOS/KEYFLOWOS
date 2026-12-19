import { describe, expect, it } from 'vitest';
import { projectActionUnderstanding } from './action-understanding.projection';

describe('RR-ACTION-UNDERSTANDING-SERVER: projectActionUnderstanding', () => {
  it('projects EXECUTED with no outcomeEvidence as EXECUTED_UNVERIFIED (verified: false)', () => {
    const res = projectActionUnderstanding({
      status: 'EXECUTED',
      outcomeEvidence: null,
    });
    expect(res.phase).toBe('EXECUTED_UNVERIFIED');
    expect(res.outcome).toEqual({ verified: false, entity: null });
    expect(res.reversibility).toBe('UNKNOWN');
  });

  it('projects EXECUTED with outcomeEvidence.status === SUCCEEDED as VERIFIED with entity', () => {
    const res = projectActionUnderstanding({
      status: 'EXECUTED',
      outcomeEvidence: {
        v: 1,
        status: 'SUCCEEDED',
        capability: 'helpdesk_create_ticket',
        entity: { kind: 'HelpdeskTicket', id: 'tkt_123' },
      },
    });
    expect(res.phase).toBe('VERIFIED');
    expect(res.outcome).toEqual({
      verified: true,
      entity: { kind: 'HelpdeskTicket', id: 'tkt_123' },
    });
  });

  it('projects EXECUTED with non-SUCCEEDED outcomeEvidence as EXECUTED_UNVERIFIED (verified: false)', () => {
    const res = projectActionUnderstanding({
      status: 'EXECUTED',
      outcomeEvidence: { v: 1, status: 'FAILED', entity: null },
    });
    expect(res.phase).toBe('EXECUTED_UNVERIFIED');
    expect(res.outcome?.verified).toBe(false);
  });

  it('projects PENDING controlRequirement kinds accurately', () => {
    expect(
      projectActionUnderstanding({
        status: 'PENDING',
        controlRequirement: { kind: 'PRINCIPAL_CONFIRMATION', reason: 'Confirm ticket creation' },
      }),
    ).toMatchObject({
      phase: 'AWAITING_CONFIRMATION',
      authority: { requirementKind: 'PRINCIPAL_CONFIRMATION', reason: 'Confirm ticket creation' },
      blockedReason: null,
    });

    expect(
      projectActionUnderstanding({
        status: 'PENDING',
        controlRequirement: { kind: 'HUMAN_APPROVAL', reason: 'Owner approval required' },
      }),
    ).toMatchObject({
      phase: 'AWAITING_APPROVAL',
      authority: { requirementKind: 'HUMAN_APPROVAL', reason: 'Owner approval required' },
    });

    expect(
      projectActionUnderstanding({
        status: 'PENDING',
        controlRequirement: { kind: 'DENY', reason: 'Policy prohibits action' },
      }),
    ).toMatchObject({
      phase: 'BLOCKED',
      blockedReason: 'Policy prohibits action',
    });

    expect(
      projectActionUnderstanding({
        status: 'PENDING',
        controlRequirement: { kind: 'NONE', reason: '' },
      }),
    ).toMatchObject({
      phase: 'CLEARED',
    });
  });

  it('projects APPROVED, REJECTED, BLOCKED, EXECUTING, FAILED, and CANCELLED phases', () => {
    expect(projectActionUnderstanding({ status: 'APPROVED' }).phase).toBe('CLEARED');
    expect(projectActionUnderstanding({ status: 'REJECTED' }).phase).toBe('DENIED');
    expect(projectActionUnderstanding({ status: 'EXECUTING' }).phase).toBe('EXECUTING');
    expect(projectActionUnderstanding({ status: 'CANCELLED' }).phase).toBe('CANCELLED');

    const blocked = projectActionUnderstanding({
      status: 'BLOCKED',
      failureReason: 'KEY_SAFE_MODE active',
    });
    expect(blocked.phase).toBe('BLOCKED');
    expect(blocked.blockedReason).toBe('KEY_SAFE_MODE active');

    const failed = projectActionUnderstanding({
      status: 'FAILED',
      failureReason: 'Downstream timeout',
      outcomeEvidence: { v: 1, status: 'FAILED', entity: null },
    });
    expect(failed.phase).toBe('FAILED');
    expect(failed.blockedReason).toBe('Downstream timeout');
    expect(failed.outcome).toEqual({ verified: false, entity: null });
  });

  it('withholds entity and redacts money text for scoped readers (D-100 / D-238)', () => {
    const scoped = projectActionUnderstanding(
      {
        status: 'EXECUTED',
        controlRequirement: { kind: 'HUMAN_APPROVAL', reason: 'Invoice total TTD 4,500 exceeds limit' },
        outcomeEvidence: {
          v: 1,
          status: 'SUCCEEDED',
          entity: { kind: 'Invoice', id: 'inv_secret_99' },
        },
      },
      { withholdOutcomeEntity: true, redactMoneyText: true },
    );
    expect(scoped.phase).toBe('VERIFIED');
    expect(scoped.outcome).toEqual({ verified: true, entity: null });
    expect(scoped.authority).toEqual({ requirementKind: 'HUMAN_APPROVAL', reason: null });

    const blockedScoped = projectActionUnderstanding(
      {
        status: 'BLOCKED',
        failureReason: 'Overdue invoice balance TTD 9,200',
      },
      { redactMoneyText: true },
    );
    expect(blockedScoped.phase).toBe('BLOCKED');
    expect(blockedScoped.blockedReason).toBeNull();
  });

  it('propagates valid tool reversibility and defaults unknown values to UNKNOWN', () => {
    expect(
      projectActionUnderstanding({ status: 'APPROVED' }, { reversibility: 'REVERSIBLE' }).reversibility,
    ).toBe('REVERSIBLE');
    expect(
      projectActionUnderstanding({ status: 'APPROVED', reversibility: 'bogus' }).reversibility,
    ).toBe('UNKNOWN');
  });
});
