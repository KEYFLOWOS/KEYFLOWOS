import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { WorkflowTemplateService, WORKFLOW_TEMPLATES, type WorkflowTemplate } from './workflow-template.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { PlannerService } from './planner.service';
import { getToolByName } from './flow-tool-registry';

vi.mock('./key-tool-sight', () => ({
  resolveKeyToolSight: vi.fn(async () => ({
    invocationRefusal: () => null,
    moduleSight: () => 'hidden',
  })),
}));

interface CreatedStepRecord {
  order: number;
  toolName?: string;
  module?: string;
  action: string;
}

describe('WorkflowTemplateService — FU-WORKFLOW-TEMPLATE-TOOLS', () => {
  let createdSteps: CreatedStepRecord[];
  let planCreateMock: ReturnType<typeof vi.fn>;
  let stepUpdateMock: ReturnType<typeof vi.fn>;
  let service: WorkflowTemplateService;

  beforeEach(() => {
    createdSteps = [];
    planCreateMock = vi.fn(async (args: { data: { steps: { create: CreatedStepRecord[] } } }) => {
      createdSteps = args.data.steps.create;
      return {
        id: 'plan-1',
        steps: createdSteps.map((s, idx) => ({ id: `step-${idx + 1}`, order: s.order, toolName: s.toolName })),
      };
    });
    stepUpdateMock = vi.fn(async () => ({}));

    const prisma = {
      client: {
        aiPlan: { create: planCreateMock },
        aiPlanStep: { update: stepUpdateMock },
      },
    } as unknown as PrismaService;
    const planner = {} as unknown as PlannerService;
    const events = {} as unknown as EventEmitter2;
    service = new WorkflowTemplateService(prisma, planner, events);
  });

  it('drops unregistered tool names in core modules and cascades to dependent steps', async () => {
    const custom: WorkflowTemplate = {
      key: 'test_unregistered_core',
      name: 'Test Core Unregistered',
      description: 'Verifies unregistered tools are dropped in core modules too',
      category: 'crm',
      steps: [
        { order: 1, toolName: 'crm_create_contact', module: 'crm', action: 'Create contact', description: 'd', riskTier: 1, dependsOnOrders: [], inputPayload: {}, expectedBenefit: 'b' },
        { order: 2, toolName: 'draft_welcome_email', module: 'crm', action: 'Draft welcome', description: 'd', riskTier: 1, dependsOnOrders: [1], inputPayload: {}, expectedBenefit: 'b' },
        { order: 3, toolName: 'create_task', module: 'crm', action: 'Follow up after welcome', description: 'd', riskTier: 1, dependsOnOrders: [2], inputPayload: {}, expectedBenefit: 'b' },
        { order: 4, toolName: 'bookings_create_booking', module: 'bookings', action: 'Book kickoff', description: 'd', riskTier: 2, dependsOnOrders: [1], inputPayload: {}, expectedBenefit: 'b' },
      ],
    };
    vi.spyOn(service, 'getTemplate').mockReturnValue(custom);

    await service.instantiateWorkflow('biz-1', custom.key, 'user-1');

    expect(createdSteps.map((s) => s.toolName)).toEqual(['crm_create_contact', 'bookings_create_booking']);
    expect(stepUpdateMock).toHaveBeenCalledWith({
      where: { id: 'step-2' },
      data: { dependsOn: ['step-1'] },
    });
  });

  it('throws 400 and writes no plan when every step uses an unregistered tool name', async () => {
    const allUnregistered: WorkflowTemplate = {
      key: 'test_all_unregistered',
      name: 'All Unregistered Core',
      description: 'All steps unregistered',
      category: 'commerce',
      steps: [
        { order: 1, toolName: 'commerce_generate_draft_invoices', module: 'commerce', action: 'Draft', description: 'd', riskTier: 2, dependsOnOrders: [], inputPayload: {}, expectedBenefit: 'b' },
        { order: 2, toolName: 'fetch_revenue_summary', module: 'commerce', action: 'Summary', description: 'd', riskTier: 1, dependsOnOrders: [1], inputPayload: {}, expectedBenefit: 'b' },
      ],
    };
    vi.spyOn(service, 'getTemplate').mockReturnValue(allUnregistered);

    await expect(service.instantiateWorkflow('biz-1', allUnregistered.key, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(planCreateMock).not.toHaveBeenCalled();
  });

  it('instantiates every built-in template with only registered flow tools', async () => {
    for (const tpl of WORKFLOW_TEMPLATES) {
      createdSteps = [];
      await service.instantiateWorkflow('biz-1', tpl.key, 'user-1');
      expect(createdSteps.length, `${tpl.key} should keep at least one registered step`).toBeGreaterThan(0);
      for (const s of createdSteps) {
        if (s.toolName) {
          expect(getToolByName(s.toolName), `${tpl.key} leaked unregistered tool ${s.toolName}`).toBeDefined();
        }
      }
    }
  });
});
