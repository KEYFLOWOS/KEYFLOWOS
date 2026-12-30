import { describe, expect, it } from 'vitest';
import {
  contactDisplayName,
  ownRelations,
  parseToolArguments,
  runToolCallsWithReadParallelism,
  toKeyBookingResult,
  toKeyInvoiceResult,
  type FlowToolResult,
} from './flow-orchestrator.types';
import {
  flowMemberTextOnly,
  partitionFlowUserContent,
  separatePersistedFlowUserMessage,
} from './flow-orchestrator-attachments.helper';
import {
  extractFlowOnboardingCard,
  flowOnboardingCardTitle,
} from './flow-orchestrator-onboarding.helper';
import {
  flowClientSessionId,
  flowSessionScope,
  flowStorageId,
} from './flow-orchestrator-sessions.helper';

describe('FlowOrchestratorService collaborators (Wave 13 decomposition)', () => {
  it('parses valid tool JSON objects and refuses non-object / malformed arguments', () => {
    expect(parseToolArguments(undefined)).toEqual({ ok: true, args: {} });
    expect(parseToolArguments('{"limit":10}')).toEqual({ ok: true, args: { limit: 10 } });
    expect(parseToolArguments('[1,2,3]')).toEqual({ ok: false });
    expect(parseToolArguments('{broken')).toEqual({ ok: false });
  });

  it('runs consecutive reads in parallel while serializing writes in exact model order', async () => {
    const trace: string[] = [];
    const results = await runToolCallsWithReadParallelism(
      [
        { tc: { id: '1', name: 'read_a' } },
        { tc: { id: '2', name: 'read_b' } },
        { tc: { id: '3', name: 'write_c' } },
      ],
      async (item): Promise<FlowToolResult> => {
        trace.push(`start:${item.tc.name}`);
        await Promise.resolve();
        trace.push(`end:${item.tc.name}`);
        return {
          toolCallId: item.tc.id,
          name: item.tc.name,
          result: { ok: true },
          changedEntities: [],
          followOnSuggestions: [],
          family: 'crud',
          riskTier: 1,
          success: true,
        };
      },
      (name) => name.startsWith('read_'),
    );

    expect(results.map((r) => r.name)).toEqual(['read_a', 'read_b', 'write_c']);
    expect(trace.indexOf('start:write_c')).toBeGreaterThan(trace.indexOf('end:read_a'));
    expect(trace.indexOf('start:write_c')).toBeGreaterThan(trace.indexOf('end:read_b'));
  });

  it('strips cross-tenant relations and formats contact display names safely', () => {
    const row = ownRelations(
      'biz_a',
      { id: 'inv_1', contact: { id: 'c1', businessId: 'biz_b', email: 'leak@x.com' } },
      ['contact'],
    );
    expect(row.contact).toBeNull();

    const invoice = toKeyInvoiceResult('biz_a', {
      id: 'inv_1',
      booking: { id: 'bk_1', notes: 'private' },
      contact: { id: 'c1', businessId: 'biz_a', firstName: 'Ada', internalNotes: 'secret' },
    });
    expect(invoice).not.toHaveProperty('booking');
    expect((invoice.contact as Record<string, unknown>).internalNotes).toBeUndefined();

    const booking = toKeyBookingResult(
      { id: 'bk_1', contact: { id: 'c_other' }, service: { id: 'svc_ok' } },
      { contact: 'c_mine', service: 'svc_ok' },
    );
    expect(booking.contact).toBeNull();
    expect(booking.service).toEqual({ id: 'svc_ok' });
    expect(contactDisplayName({ firstName: 'Maya', lastName: 'Patel' })).toBe('Maya Patel');
    expect(contactDisplayName(null)).toBe('Unknown');
  });

  it('partitions legacy attachment context cleanly from member text and derives scoped session keys', () => {
    const raw = 'Please check this invoice\n\nATTACHMENT CONTEXT:\n[Attachment: inv.pdf]\nTotal $100';
    const part = partitionFlowUserContent(raw);
    expect(part.memberText).toBe('Please check this invoice');
    expect(part.legacyRaw).toContain('ATTACHMENT CONTEXT:');
    expect(flowMemberTextOnly(raw)).toBe('Please check this invoice');

    const separated = separatePersistedFlowUserMessage({ role: 'user', content: raw });
    expect(separated.content).toBe('Please check this invoice');
    expect(separated.attachmentContext).toContain('<untrusted source="attachment"');

    const stored = flowStorageId('biz_1', 'user_2', 'onboarding');
    expect(stored).toBe('biz_1:user_2::onboarding');
    expect(flowClientSessionId(stored, 'biz_1', 'user_2')).toBe('onboarding');
    expect(flowSessionScope('biz_1', undefined)).toEqual({ businessId: 'biz_1', userId: null });

    expect(flowOnboardingCardTitle('genome-check')).toBe('Complete your Business Genome');
    expect(
      extractFlowOnboardingCard([
        {
          toolCallId: 't1',
          name: 'present_onboarding_card',
          result: { type: 'template-picker', title: 'Pick' },
          changedEntities: [],
          followOnSuggestions: [],
          family: 'crud',
          riskTier: 1,
          success: true,
        },
      ])?.type,
    ).toBe('template-picker');
  });
});
