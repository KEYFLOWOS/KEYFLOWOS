import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { UploadsService } from './uploads.service';
import { UploadsController } from './uploads.controller';

describe('SEC-SWEEP-1 UploadsService: tenant-bound presigned upload paths', () => {
  it('binds requested upload URLs strictly to businessId and normalizes objectPath', async () => {
    const service = new UploadsService();
    const mockStorage = {
      getObjectEntityUploadURL: vi
        .fn()
        .mockResolvedValue('https://storage.local/uploads/biz_tenant_9/file-123.png?sig=abc'),
      normalizeObjectEntityPath: vi.fn().mockReturnValue('/objects/biz_tenant_9/file-123.png'),
    };
    (service as unknown as { objectStorage: typeof mockStorage }).objectStorage = mockStorage;

    const result = await service.getUploadUrl('biz_tenant_9');
    expect(mockStorage.getObjectEntityUploadURL).toHaveBeenCalledWith('biz_tenant_9');
    expect(mockStorage.normalizeObjectEntityPath).toHaveBeenCalledWith(
      'https://storage.local/uploads/biz_tenant_9/file-123.png?sig=abc',
    );
    expect(result).toEqual({
      uploadURL: 'https://storage.local/uploads/biz_tenant_9/file-123.png?sig=abc',
      objectPath: '/objects/biz_tenant_9/file-123.png',
    });
  });

  it('AUDIT-P0-WAVE-1: UploadsController rejects image/svg+xml to prevent stored XSS and allows safe image/png', async () => {
    const getUploadUrl = vi.fn().mockResolvedValue({
      uploadURL: 'https://storage.local/uploads/biz_1/f.png',
      objectPath: '/objects/uploads/biz_1/f.png',
    });
    const controller = new UploadsController({ getUploadUrl } as unknown as UploadsService);

    await expect(
      controller.requestUploadUrl('biz_1', {
        name: 'payload.svg',
        contentType: 'image/svg+xml',
        size: 1024,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(getUploadUrl).not.toHaveBeenCalled();

    const allowed = await controller.requestUploadUrl('biz_1', {
      name: 'logo.png',
      contentType: 'image/png',
      size: 2048,
    });
    expect(allowed.objectPath).toBe('/objects/uploads/biz_1/f.png');
    expect(getUploadUrl).toHaveBeenCalledWith('biz_1');
  });
});
