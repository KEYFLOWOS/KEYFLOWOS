import { describe, it, expect } from 'vitest';
import { extractDecisionsAndRuleProposals } from '../ai/decision-rule-extractor.service';
import { evaluateContractRisk } from './contract-risk-evaluator';

describe('B07: Organizational Memory (Chat Digest -> Rule Proposals) & Contract Review Risk Escalation', () => {
  it('extracts decisions and approval-gated rule proposals with source provenance and never auto-applies them', () => {
    const res = extractDecisionsAndRuleProposals({
      businessId: 'biz_chs',
      threadId: 'thr_ops_42',
      startingRuleVersion: 3,
      messages: [
        {
          messageId: 'm1',
          speakerId: 'usr_owner',
          timestampIso: '2026-12-15T14:00:00Z',
          text: 'Good morning team, checking on the ITE supplier orders.',
        },
        {
          messageId: 'm2',
          speakerId: 'usr_owner',
          timestampIso: '2026-12-15T14:02:00Z',
          text: 'Going forward, always require dual clinical and commercial approval before sending any ITE purchase order.',
        },
        {
          messageId: 'm3',
          speakerId: 'usr_ops',
          timestampIso: '2026-12-15T14:05:00Z',
          text: 'Agreed to apply a 10% loyalty discount on bilateral fittings.',
        },
      ],
    });

    expect(res.llmCalls).toBe(0);
    expect(res.decisions.length).toBe(2);
    expect(res.decisions[0].category).toBe('PROCUREMENT');
    expect(res.decisions[1].category).toBe('PRICING');
    expect(res.ruleProposals.length).toBe(1);
    expect(res.ruleProposals[0].ruleVersion).toBe(3);
    expect(res.ruleProposals[0].status).toBe('PROPOSED');
    expect(res.ruleProposals[0].requiresHumanApproval).toBe(true);
    expect(res.ruleProposals[0].autoApplied).toBe(false);
    expect(res.ruleProposals[0].sourceMessageId).toBe('m2');
  });

  it('NEGATIVE CONTROL: Contract risk evaluator flags unlimited liability, PHI/HIPAA BAA, and auto-renewal for mandatory legal escalation', () => {
    const evalRes = evaluateContractRisk({
      contractId: 'ctr_supplier_1',
      clauses: [
        {
          title: 'Indemnity & Liability',
          body: 'Vendor imposes unlimited liability and requires customer to indemnify against all data breach and HIPAA business associate claims.',
        },
        {
          title: 'Term & Renewal',
          body: 'This agreement will automatically renew for 24 months unless cancelled 90 days prior.',
        },
      ],
    });

    expect(evalRes.llmCalls).toBe(0);
    expect(evalRes.overallRisk).toBe('HIGH');
    expect(evalRes.legalEscalationRequired).toBe(true);
    expect(evalRes.flags.map((f) => f.code)).toContain('UNLIMITED_LIABILITY');
    expect(evalRes.flags.map((f) => f.code)).toContain('DATA_BREACH_STRICT_INDEMNITY');
    expect(evalRes.flags.map((f) => f.code)).toContain('AUTO_RENEWAL_LOCKIN');
  });

  it('clears clean standard commercial contract without spurious escalation', () => {
    const clean = evaluateContractRisk({
      contractId: 'ctr_clean_1',
      clauses: [
        {
          title: 'Payment Terms',
          body: 'Invoices are payable net 30 days in TTD. Either party may terminate with 30 days written notice.',
        },
      ],
    });
    expect(clean.overallRisk).toBe('CLEAR');
    expect(clean.legalEscalationRequired).toBe(false);
    expect(clean.flags).toEqual([]);
  });
});
