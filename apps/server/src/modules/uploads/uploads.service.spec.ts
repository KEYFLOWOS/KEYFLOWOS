import { describe, it, expect, vi } from 'vitest';
import { UploadsService } from './uploads.service';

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
});
