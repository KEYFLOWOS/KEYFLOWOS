/**
 * V1-AR-ACCESS-2 (C-7): an invoice id written onto a project or a project
 * milestone must name an invoice of the same business (not deleted); any other
 * id is the 404 of an unknown invoice and nothing is written. null unlinks;
 * an absent field leaves the link as it is.
 */
import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { ProjectsService } from './projects.service';

const BIZ = 'biz_c7';
const PROJECT = 'proj_c7';
const MILESTONE = 'ms_c7';
const OWN_INVOICE = 'inv_own';
const FOREIGN_INVOICE = 'inv_foreign';
const INVOICES = [
  { id: OWN_INVOICE, businessId: BIZ, deletedAt: null },
  { id: FOREIGN_INVOICE, businessId: 'biz_other', deletedAt: null },
];

function harness() {
  const writes = {
    projectCreate: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: PROJECT, name: data.name ?? 'p', description: null, contactId: null, status: 'ACTIVE', ...data })),
    projectUpdate: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: PROJECT, name: 'p', description: null, contactId: null, status: 'ACTIVE', ...data })),
    milestoneUpdate: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: MILESTONE, ...data })),
  };
  const prisma = {
    client: {
      invoice: {
        findFirst: vi.fn(async ({ where }: { where: { id: string; businessId?: string } }) =>
          INVOICES.find((i) => i.id === where.id && (where.businessId === undefined || i.businessId === where.businessId)) ?? null),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => INVOICES.find((i) => i.id === where.id) ?? null),
      },
      project: { create: writes.projectCreate, update: writes.projectUpdate },
      projectMilestone: {
        findFirst: vi.fn(async () => ({ id: MILESTONE, projectId: PROJECT })),
        update: writes.milestoneUpdate,
      },
      projectTemplate: { findFirst: vi.fn(async () => ({ id: 'tpl_1', businessId: BIZ, name: 'Tpl', taskTitles: ['a'] })) },
      businessGoal: { findFirst: vi.fn(async () => ({ id: 'goal_1' })) },
    },
  };
  const svc = Object.create(ProjectsService.prototype) as ProjectsService;
  Object.assign(svc as unknown as Record<string, unknown>, {
    prisma,
    events: { emit: vi.fn() },
    timeline: { recordEvent: vi.fn(async () => undefined) },
  });
  return { svc, writes };
}

async function refusedWith404(p: Promise<unknown>) {
  await expect(p).rejects.toBeInstanceOf(NotFoundException);
}

describe("C-7: a project's invoice link names an invoice of the same business", () => {
  it('ARB-21 RED-BEFORE: updateMilestone with another business\'s invoice id is a 404 and writes nothing', async () => {
    const { svc, writes } = harness();
    await refusedWith404(svc.updateMilestone(MILESTONE, PROJECT, BIZ, { invoiceId: FOREIGN_INVOICE }));
    expect(writes.milestoneUpdate).not.toHaveBeenCalled();
  });

  it('ARB-22 RED-BEFORE: createProject, updateProject and createFromTemplate with another business\'s invoice id are 404s and write nothing', async () => {
    const { svc, writes } = harness();
    await refusedWith404(svc.createProject(BIZ, { name: 'P', invoiceId: FOREIGN_INVOICE }));
    await refusedWith404(svc.updateProject(BIZ, PROJECT, { invoiceId: FOREIGN_INVOICE }));
    await refusedWith404(svc.createFromTemplate(BIZ, 'tpl_1', { invoiceId: FOREIGN_INVOICE }));
    expect(writes.projectCreate).not.toHaveBeenCalled();
    expect(writes.projectUpdate).not.toHaveBeenCalled();
  });

  it('ARB-22b control: the business\'s own invoice id and null are written', async () => {
    const { svc, writes } = harness();
    await svc.updateMilestone(MILESTONE, PROJECT, BIZ, { invoiceId: OWN_INVOICE });
    await svc.updateMilestone(MILESTONE, PROJECT, BIZ, { invoiceId: null });
    expect(writes.milestoneUpdate.mock.calls.map((c) => c[0].data.invoiceId)).toEqual([OWN_INVOICE, null]);
    await svc.createProject(BIZ, { name: 'P', invoiceId: OWN_INVOICE });
    expect(writes.projectCreate.mock.calls[0][0].data.invoiceId).toBe(OWN_INVOICE);
  });
});
