import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { DocumentsController } from './documents.controller';

function makeHarness(pendingReviewsCount = 0) {
  const versionUpdate = vi.fn().mockResolvedValue({});
  const instanceUpdate = vi.fn().mockResolvedValue({});
  const changeLogCreate = vi.fn().mockResolvedValue({});
  const reviewUpdate = vi.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => ({
    id: 'rev_1',
    ...args.data,
  }));

  const instanceRow = {
    id: 'doc_1',
    businessId: 'biz_chs',
    status: 'DRAFT',
    reviewTasks: Array.from({ length: pendingReviewsCount }, (_, idx) => ({
      id: `rev_${idx}`,
      status: 'PENDING',
    })),
    versions: [{ id: 'ver_1', versionNumber: 1 }],
  };

  const prismaStub = {
    client: {
      documentInstance: {
        findFirst: vi.fn().mockResolvedValue(instanceRow),
        update: instanceUpdate,
      },
      documentVersion: {
        update: versionUpdate,
      },
      documentChangeLog: {
        create: changeLogCreate,
      },
      reviewTask: {
        findFirst: vi.fn().mockResolvedValue({ id: 'rev_1', businessId: 'biz_chs', status: 'PENDING' }),
        update: reviewUpdate,
      },
    },
  } as unknown as ConstructorParameters<typeof DocumentsService>[0];

  const service = new DocumentsService(
    prismaStub,
    {} as unknown as ConstructorParameters<typeof DocumentsService>[1],
    {} as unknown as ConstructorParameters<typeof DocumentsService>[2],
    {} as unknown as ConstructorParameters<typeof DocumentsService>[3],
    {} as unknown as ConstructorParameters<typeof DocumentsService>[4],
  );

  return { service, versionUpdate, instanceUpdate, changeLogCreate, reviewUpdate };
}

describe('B01: Server-Authoritative Document Approver & Reviewer Identity', () => {
  it('persists authenticated approvedBy on DocumentVersion and audit log on APPROVED transition', async () => {
    const { service, versionUpdate, changeLogCreate } = makeHarness(0);

    await service.updateStatus('biz_chs', 'doc_1', 'APPROVED', 'user_aud_owner');

    expect(versionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ver_1' },
        data: expect.objectContaining({
          approvalStatus: 'APPROVED',
          approvedBy: 'user_aud_owner',
        }),
      }),
    );
    expect(changeLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          changedBy: 'user_aud_owner',
          previousValue: 'DRAFT',
          newValue: 'APPROVED',
        }),
      }),
    );
  });

  it('NEGATIVE CONTROL: refuses APPROVED transition when authenticated actorId is missing or blank', async () => {
    const { service, versionUpdate, instanceUpdate } = makeHarness(0);

    await expect(service.updateStatus('biz_chs', 'doc_1', 'APPROVED', undefined)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.updateStatus('biz_chs', 'doc_1', 'APPROVED', '   ')).rejects.toThrow(
      ForbiddenException,
    );
    expect(instanceUpdate).not.toHaveBeenCalled();
    expect(versionUpdate).not.toHaveBeenCalled();
  });

  it('still blocks APPROVED when pending reviews exist even with authenticated approver', async () => {
    const { service, versionUpdate } = makeHarness(1);

    await expect(service.updateStatus('biz_chs', 'doc_1', 'APPROVED', 'user_aud_owner')).rejects.toThrow(
      BadRequestException,
    );
    expect(versionUpdate).not.toHaveBeenCalled();
  });

  it('NEGATIVE CONTROL: resolveReview ignores spoofed body.resolvedBy and records authenticated actorId', async () => {
    const { service, reviewUpdate } = makeHarness(0);

    await service.resolveReview(
      'biz_chs',
      'rev_1',
      { status: 'APPROVED', notes: 'ITE form verified', resolvedBy: 'spoofed_admin_id' },
      'user_real_reviewer',
    );

    expect(reviewUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'rev_1' },
        data: expect.objectContaining({
          status: 'APPROVED',
          resolvedBy: 'user_real_reviewer',
        }),
      }),
    );
  });

  it('NEGATIVE CONTROL: resolveReview fails closed when authenticated actorId is absent', async () => {
    const { service, reviewUpdate } = makeHarness(0);

    await expect(
      service.resolveReview('biz_chs', 'rev_1', { status: 'APPROVED', resolvedBy: 'spoofed' }, undefined),
    ).rejects.toThrow(ForbiddenException);
    expect(reviewUpdate).not.toHaveBeenCalled();
  });

  it('DocumentsController forwards req.user.id to updateStatus and resolveReview', async () => {
    const updateStatus = vi.fn().mockResolvedValue({ ok: true });
    const resolveReview = vi.fn().mockResolvedValue({ ok: true });
    const controller = new DocumentsController({
      updateStatus,
      resolveReview,
    } as unknown as ConstructorParameters<typeof DocumentsController>[0]);

    await controller.updateStatus('biz_chs', 'doc_1', { status: 'APPROVED' }, { user: { id: 'usr_42' } });
    expect(updateStatus).toHaveBeenCalledWith('biz_chs', 'doc_1', 'APPROVED', 'usr_42');

    await controller.resolveReview(
      'biz_chs',
      'rev_1',
      { status: 'APPROVED', resolvedBy: 'spoofed' },
      { user: { id: 'usr_99' } },
    );
    expect(resolveReview).toHaveBeenCalledWith(
      'biz_chs',
      'rev_1',
      { status: 'APPROVED', resolvedBy: 'spoofed' },
      'usr_99',
    );
  });
});
