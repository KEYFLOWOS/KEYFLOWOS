/**
 * P305b+c R1 regression pin (D-331, D-332):
 * multer@2.5.0 changed LIMIT_UNEXPECTED_FILE's message from "Unexpected field"
 * to "Unexpected file field" and added 4 new DoS-mitigation codes
 * (LIMIT_FIELD_NESTING, LIMIT_FIELD_ARRAY_INDEX, INVALID_FIELD_NAME,
 * STREAM_DESTROYED). Because @nestjs/platform-express@11.1.19 switches on
 * error.message rather than error.code, these MulterErrors reach
 * GlobalHttpExceptionFilter raw. The filter must map them to 4xx (413 for
 * LIMIT_FILE_SIZE, 400 for all other known client MulterError codes) without
 * recording a 500 into errorRegistry.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  type ArgumentsHost,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FileInterceptor } from '@nestjs/platform-express';
import request from 'supertest';
import { MulterError } from 'multer';
import { GlobalHttpExceptionFilter } from './http-exception.filter';
import { errorRegistry } from '../observability/error-registry';

@Controller('test-multer')
class TestMulterUploadController {
  @Post('single')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 16 } }))
  uploadSingle(@UploadedFile() file: Express.Multer.File) {
    return { ok: true, size: file?.size ?? 0 };
  }
}

function makeMockHost(path = '/test-multer/single') {
  const statusCalls: number[] = [];
  const jsonPayloads: Record<string, unknown>[] = [];
  const res = {
    headersSent: false,
    writableEnded: false,
    status(code: number) {
      statusCalls.push(code);
      return this;
    },
    json(payload: Record<string, unknown>) {
      jsonPayloads.push(payload);
      return this;
    },
  };
  const req = {
    method: 'POST',
    url: path,
    route: { path },
    baseUrl: '',
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => req,
    }),
  } as unknown as ArgumentsHost;
  return { host, statusCalls, jsonPayloads, res };
}

describe('GlobalHttpExceptionFilter MulterError handling (multer@2.5.0 compatibility)', () => {
  beforeEach(() => {
    errorRegistry.reset();
  });

  it('returns 400 (not 500) and does not record to errorRegistry when FileInterceptor receives an unexpected file field or extra file', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TestMulterUploadController],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    await app.init();

    try {
      const wrongFieldRes = await request(app.getHttpServer())
        .post('/test-multer/single')
        .attach('wrongField', Buffer.from('hello'), 'test.txt');

      expect(wrongFieldRes.status).toBe(400);
      expect(wrongFieldRes.body.code).toBe('BAD_REQUEST');
      expect(wrongFieldRes.body.statusCode).toBe(400);
      expect(wrongFieldRes.body.message).toBe('Unexpected file field');

      const extraFileRes = await request(app.getHttpServer())
        .post('/test-multer/single')
        .attach('file', Buffer.from('a'), 'a.txt')
        .attach('file', Buffer.from('b'), 'b.txt');

      expect(extraFileRes.status).toBe(400);
      expect(extraFileRes.body.code).toBe('BAD_REQUEST');

      const oversizedRes = await request(app.getHttpServer())
        .post('/test-multer/single')
        .attach('file', Buffer.alloc(64, 'x'), 'big.txt');

      expect(oversizedRes.status).toBe(413);

      const validRes = await request(app.getHttpServer())
        .post('/test-multer/single')
        .attach('file', Buffer.from('ok'), 'ok.txt');

      expect(validRes.status).toBe(201);
      expect(validRes.body).toEqual({ ok: true, size: 2 });

      expect(errorRegistry.snapshot().total).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('maps every known multer@2.5.0 client MulterError code to 400/413 without reflecting attacker field names or recording to errorRegistry', () => {
    const filter = new GlobalHttpExceptionFilter();

    const expected400Codes = [
      'LIMIT_PART_COUNT',
      'LIMIT_FILE_COUNT',
      'LIMIT_FIELD_KEY',
      'LIMIT_FIELD_VALUE',
      'LIMIT_FIELD_COUNT',
      'LIMIT_UNEXPECTED_FILE',
      'MISSING_FIELD_NAME',
      'LIMIT_FIELD_NESTING',
      'LIMIT_FIELD_ARRAY_INDEX',
      'INVALID_FIELD_NAME',
      'STREAM_DESTROYED',
    ] as const;

    for (const code of expected400Codes) {
      const { host, statusCalls, jsonPayloads } = makeMockHost();
      const err = new MulterError(code as MulterError['code'], 'attacker<script>field'.repeat(10));
      filter.catch(err, host);

      expect(statusCalls, `expected 400 for ${code}`).toEqual([400]);
      expect(jsonPayloads[0]?.code).toBe('BAD_REQUEST');
      expect(jsonPayloads[0]?.error).toBe('Bad Request');
      expect(String(jsonPayloads[0]?.message)).not.toContain('attacker<script>');
    }

    const sizeCase = makeMockHost();
    filter.catch(new MulterError('LIMIT_FILE_SIZE', 'file'), sizeCase.host);
    expect(sizeCase.statusCalls).toEqual([413]);
    expect(sizeCase.jsonPayloads[0]?.code).toBe('PAYLOAD_TOO_LARGE');
    expect(sizeCase.jsonPayloads[0]?.error).toBe('Payload Too Large');

    expect(errorRegistry.snapshot().total).toBe(0);
  });

  it('fails closed to 500 and records to errorRegistry for an unknown MulterError code or non-Multer Error', () => {
    const filter = new GlobalHttpExceptionFilter();
    const { host, statusCalls, jsonPayloads } = makeMockHost();

    const unknownMulterErr = new MulterError('UNKNOWN_INTERNAL_CODE' as MulterError['code']);
    filter.catch(unknownMulterErr, host);

    expect(statusCalls).toEqual([500]);
    expect(jsonPayloads[0]?.code).toBe('INTERNAL_SERVER_ERROR');
    expect(errorRegistry.snapshot().total).toBe(1);
  });

  it('does not write a response body when headersSent or writableEnded is already true (e.g. STREAM_DESTROYED)', () => {
    const filter = new GlobalHttpExceptionFilter();
    const { host, statusCalls, jsonPayloads, res } = makeMockHost();
    res.headersSent = true;

    filter.catch(new MulterError('STREAM_DESTROYED' as MulterError['code']), host);

    expect(statusCalls).toEqual([]);
    expect(jsonPayloads).toEqual([]);
    expect(errorRegistry.snapshot().total).toBe(0);
  });
});
