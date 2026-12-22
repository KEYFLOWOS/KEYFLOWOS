import { describe, expect, it } from 'vitest';
import {
  resolveToolMenuBudget,
  selectTopKToolsDeterministic,
  tokenizeDeterministic,
  type OpenAiToolDefLike,
} from './deterministic-tool-ranker';

function makeTool(name: string, description = '', props: string[] = []): OpenAiToolDefLike {
  const properties: Record<string, unknown> = {};
  for (const p of props) properties[p] = { type: 'string' };
  return {
    type: 'function',
    function: {
      name,
      description,
      parameters: { type: 'object', properties },
    },
  };
}

describe('deterministic-tool-ranker (Okapi BM25 + Local-AI Budget)', () => {
  it('resolveToolMenuBudget respects explicit KEYFLOW_LOCAL_MAX_TOOLS clamped to 8..128', () => {
    expect(resolveToolMenuBudget({ KEYFLOW_LOCAL_MAX_TOOLS: '16' } as any)).toBe(16);
    expect(resolveToolMenuBudget({ KEYFLOW_LOCAL_MAX_TOOLS: '2' } as any)).toBe(8);
    expect(resolveToolMenuBudget({ KEYFLOW_LOCAL_MAX_TOOLS: '500' } as any)).toBe(128);
  });

  it('resolveToolMenuBudget auto-selects 16 for local/native AI and 128 for cloud', () => {
    expect(resolveToolMenuBudget({ KEYFLOW_NATIVE_AI_FIRST: 'true' } as any)).toBe(16);
    expect(resolveToolMenuBudget({ AI_INTEGRATIONS_OPENAI_BASE_URL: 'http://127.0.0.1:4747/v1' } as any)).toBe(16);
    expect(resolveToolMenuBudget({ AI_INTEGRATIONS_OPENAI_BASE_URL: 'http://localhost:11434/v1' } as any)).toBe(16);
    expect(resolveToolMenuBudget({ AI_INTEGRATIONS_OPENAI_BASE_URL: 'https://api.openai.com/v1' } as any)).toBe(128);
    expect(resolveToolMenuBudget({} as any)).toBe(128);
  });

  it('BM25 ranks high-IDF domain-specific tools above generic noise deterministically', () => {
    const tools: OpenAiToolDefLike[] = [];
    for (let i = 0; i < 40; i++) {
      tools.push(makeTool(`crm_generic_action_${i}`, 'Create or update a generic record in the workspace'));
    }
    tools.push(makeTool('finance_post_journal_entry', 'Post a double-entry accounting journal ledger entry', ['debitAccount', 'creditAccount']));
    tools.push(makeTool('payroll_approve_run', 'Approve a monthly payroll disbursement run', ['payrollRunId']));

    const selected = selectTopKToolsDeterministic(tools, 'post a double-entry journal ledger entry', 5);
    expect(selected).toHaveLength(5);
    expect(selected.map((t) => t.function.name)).toContain('finance_post_journal_entry');
  });

  it('pins tenant-bound mcp__* tools even under tight local-AI 16-tool budget', () => {
    const tools: OpenAiToolDefLike[] = [];
    for (let i = 0; i < 60; i++) {
      tools.push(makeTool(`crm_contact_tool_${i}`, 'Search and update CRM contact invoices and orders'));
    }
    tools.push(makeTool('mcp__motherland__github_list_prs', 'List open pull requests on GitHub'));
    tools.push(makeTool('mcp__motherland__drive_read_file', 'Read coordination document from Google Drive'));
    tools.push(makeTool('mcp__motherland__keyflow_constitution_query', 'Query Living Constitution clauses'));

    const selected = selectTopKToolsDeterministic(tools, 'search crm contact invoices', 16);
    const names = selected.map((t) => t.function.name);
    expect(selected).toHaveLength(16);
    expect(names).toContain('mcp__motherland__github_list_prs');
    expect(names).toContain('mcp__motherland__drive_read_file');
    expect(names).toContain('mcp__motherland__keyflow_constitution_query');
  });

  it('tokenizeDeterministic filters stop words and short tokens', () => {
    expect(tokenizeDeterministic('Please show me the invoice_total for Q4!')).toEqual(['invoice', 'total']);
  });
});
