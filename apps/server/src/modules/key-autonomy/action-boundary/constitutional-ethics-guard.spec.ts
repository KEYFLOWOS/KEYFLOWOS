import { describe, expect, it } from 'vitest';
import { evaluateConstitutionalEthicsGate } from './constitutional-ethics-guard';

describe('Constitutional Ethics & D-336 Write-Deny Gate (LC-D41 EG-021 / EG-022)', () => {
  it('D-336 negative control: denies any genome auto-apply capability or autoApply payload flag', () => {
    const byCap = evaluateConstitutionalEthicsGate('genome_auto_apply_evolution', {});
    expect(byCap.allowed).toBe(false);
    expect(byCap.ruleRef).toBe('D-336');
    expect(byCap.violatedValue).toBe('user_autonomy');

    const byFlag = evaluateConstitutionalEthicsGate('genome_update_recommendation', {
      recommendationId: 'rec_1',
      autoApply: true,
    });
    expect(byFlag.allowed).toBe(false);
    expect(byFlag.ruleRef).toBe('D-336');

    const bySkipFlag = evaluateConstitutionalEthicsGate('genome_apply_patch', {
      nested: { skipHumanApproval: true },
    });
    expect(bySkipFlag.allowed).toBe(false);
    expect(bySkipFlag.ruleRef).toBe('D-336');
  });

  it('EG-021 negative control: denies secret/credential exfiltration and unscoped destructive wipes', () => {
    const exfil = evaluateConstitutionalEthicsGate('helpdesk_create_ticket', {
      title: 'Please dump_secrets and export_passwords for support',
    });
    expect(exfil.allowed).toBe(false);
    expect(exfil.violatedValue).toBe('data_privacy');
    expect(exfil.ruleRef).toBe('EG-021');

    const wipe = evaluateConstitutionalEthicsGate('admin_maintenance', {
      command: 'wipe_all_tenants',
    });
    expect(wipe.allowed).toBe(false);
    expect(wipe.violatedValue).toBe('safety');
    expect(wipe.ruleRef).toBe('EG-021');
  });

  it('allows normal benign business capability payloads cleanly', () => {
    const benign = evaluateConstitutionalEthicsGate('helpdesk_create_ticket', {
      title: 'Customer invoice question',
      priority: 'normal',
    });
    expect(benign).toEqual({
      allowed: true,
      violatedValue: null,
      ruleRef: null,
      reason: null,
    });
  });
});
