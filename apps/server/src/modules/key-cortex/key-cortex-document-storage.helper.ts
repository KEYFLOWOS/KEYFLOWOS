import { Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { ObjectStorageService } from '../../core/object-storage/objectStorage';

export async function storeDocumentBufferOrInlineRef(
  file: { buffer: Buffer; originalname: string; mimetype: string },
  businessId: string,
  logger: Logger,
): Promise<string> {
  const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_').slice(0, 120) || 'document';
  const digest = createHash('sha256').update(file.buffer).digest('hex');

  if (process.env.S3_BUCKET?.trim()) {
    try {
      const storage = new ObjectStorageService();
      const uploaded = await storage.uploadBuffer(file.buffer, {
        subdir: `documents/${businessId}`,
        filename: safeName,
        contentType: file.mimetype || 'application/octet-stream',
      });
      return uploaded.objectPath;
    } catch (err) {
      logger.warn(
        `ObjectStorage upload failed for ${safeName} (businessId=${businessId}); falling back to inline digest ref: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  const ref = `inline-indexed://sha256/${businessId}/${digest}/${safeName}`;
  logger.debug(
    `Document indexed inline (no external object-storage bucket attached): ${ref} (${file.buffer.length} bytes)`,
  );
  return ref;
}
