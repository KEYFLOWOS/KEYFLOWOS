import { describe, it, expect, vi } from 'vitest';
import { Readable } from 'node:stream';
import { ObjectStorageService, type S3FileRef } from './objectStorage';

describe('AUDIT-P0-WAVE-1: ObjectStorageService traversal defense & download security headers', () => {
  it('searchPublicObject rejects path traversal, backslashes, and null bytes before touching S3', async () => {
    const svc = new ObjectStorageService();
    for (const bad of [
      '',
      '../private/secret.pdf',
      'logos/../../etc/passwd',
      'logos\\evil.png',
      'logos/file\0.png',
      './.',
    ]) {
      await expect(svc.searchPublicObject(bad)).resolves.toBeNull();
    }
  });

  it('downloadObject enforces nosniff, sandboxed CSP, and Content-Disposition attachment', async () => {
    const svc = new ObjectStorageService();
    const headers: Record<string, string> = {};
    const body = Readable.from([Buffer.from('<svg onload=alert(1)></svg>')]);

    const fakeFile: S3FileRef = {
      bucket: 'test-bucket',
      key: 'private/uploads/biz_1/sample.svg',
      getMetadata: vi.fn().mockResolvedValue({}),
      setMetadata: vi.fn().mockResolvedValue(undefined),
      exists: vi.fn().mockResolvedValue(true),
      read: vi.fn().mockResolvedValue({
        body,
        contentType: 'image/svg+xml',
        contentLength: 29,
      }),
    };

    const chunks: Buffer[] = [];
    const fakeRes = {
      headersSent: false,
      set: vi.fn((map: Record<string, string>) => {
        Object.assign(headers, map);
      }),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      end: vi.fn(),
      write: vi.fn((chunk: Buffer) => {
        chunks.push(Buffer.from(chunk));
        return true;
      }),
      on: vi.fn(),
      once: vi.fn(),
      emit: vi.fn(),
    };

    // Intercept pipe so the stream completes cleanly without needing a full http.ServerResponse.
    const pipeSpy = vi.spyOn(body, 'pipe').mockImplementation((dest: any) => dest);

    await svc.downloadObject(fakeFile, fakeRes as any);

    expect(pipeSpy).toHaveBeenCalledWith(fakeRes);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Content-Security-Policy']).toBe("default-src 'none'; sandbox");
    expect(headers['Content-Disposition']).toBe('attachment');
    expect(headers['Cache-Control']).toContain('private');
  });
});
