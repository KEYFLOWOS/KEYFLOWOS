import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { DocumentsService } from './documents.service';
import { GoogleDriveService, sanitizeRichHtml } from '../google-drive/google-drive.service';
import { documentGeneratedTemplate, verificationEmailTemplate } from '../notifications/templates/account-and-alerts.templates';
import { OsController } from '../os/os.controller';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { BlueprintOnboardingService } from '../ai/blueprint-onboarding.service';

describe('Wave 3C: Documents XSS/IDOR, Email escaping, OsController scope, Drive PKCE & Onboarding Redis persistence', () => {
  it('sanitizes XSS payloads on importBodyFromDrive and updateSection when contentFormat is HTML', async () => {
    const createdSections: Array<Record<string, unknown>> = [];
    const updatedSections: Array<Record<string, unknown>> = [];
    const inst = {
      id: 'doc_1',
      businessId: 'biz_1',
      sections: [
        { id: 'sec_1', sectionKey: 'body', content: '<p>old</p>', contentFormat: 'HTML', editableMode: 'GUIDED' },
      ],
      versions: [],
      reviewTasks: [],
      changeLogs: [],
      documentType: { category: {} },
    };
    const tx = {
      documentSection: {
        deleteMany: vi.fn(async () => ({ count: 1 })),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createdSections.push(data);
          return data;
        }),
      },
      documentInstance: { update: vi.fn(async () => ({})) },
    };
    const prisma = {
      client: {
        documentInstance: { findFirst: vi.fn(async () => inst) },
        documentSection: {
          update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            updatedSections.push(data);
            return data;
          }),
        },
        documentChangeLog: { create: vi.fn(async () => ({})) },
        $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      },
    };
    const svc = new DocumentsService(prisma as never, undefined, {} as never, undefined, {} as never);

    await svc.importBodyFromDrive('biz_1', 'doc_1', {
      driveFileId: 'file_1',
      driveFileName: 'Imported',
      driveFileMimeType: 'text/html',
      content: '<p>Safe</p><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">click</a>',
      contentFormat: 'HTML',
    });

    expect(createdSections).toHaveLength(1);
    const importedHtml = String(createdSections[0].content);
    expect(importedHtml).toContain('<p>Safe</p>');
    expect(importedHtml).not.toContain('<script');
    expect(importedHtml).not.toContain('onerror');
    expect(importedHtml).not.toContain('javascript:');

    await svc.updateSection('biz_1', 'doc_1', 'body', {
      content: '<h2>Heading</h2><iframe src="https://evil.test"></iframe>',
    });
    expect(updatedSections).toHaveLength(1);
    expect(String(updatedSections[0].content)).not.toContain('<iframe');
    expect(sanitizeRichHtml('<svg onload=alert(1)><b>ok</b></svg>')).toBe('<b>ok</b>');
  });

  it('blocks cross-tenant IDOR in upsertOrgStandard and deleteOrgStandard', async () => {
    const prisma = {
      client: {
        orgStandard: {
          findFirst: vi.fn(async () => null),
          update: vi.fn(),
        },
      },
    };
    const svc = new DocumentsService(prisma as never, undefined, {} as never, undefined, {} as never);

    await expect(
      svc.upsertOrgStandard('biz_attacker', { id: 'std_victim', category: 'legal', rule: 'pwned' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.deleteOrgStandard('biz_attacker', 'std_victim')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.client.orgStandard.update).not.toHaveBeenCalled();
  });

  it('HTML-escapes all interpolated fields and rejects javascript: URLs in document & verification emails', () => {
    const docEmail = documentGeneratedTemplate({
      businessName: 'Acme <script>alert(1)</script>',
      customerName: '<b>Bob</b>',
      documentTitle: 'NDA <img src=x onerror=alert(1)>',
      documentTypeName: 'Contract',
      categoryName: 'Legal',
      riskTier: 'RED',
      documentId: 'doc_1',
      version: 1,
      sections: [{ name: '<script>s</script>', content: '<img src=x onerror=alert(2)>' }],
      documentUrl: 'javascript:alert(3)',
    });
    expect(docEmail.html).not.toContain('<script>alert(1)</script>');
    expect(docEmail.html).not.toContain('<img src=x onerror=alert(1)>');
    expect(docEmail.html).not.toContain('href="javascript:alert(3)"');
    expect(docEmail.html).toContain('&lt;script&gt;');

    const verifyEmail = verificationEmailTemplate({
      recipientName: '<script>x</script>',
      recipientEmail: 'a@b.com',
      confirmationUrl: 'javascript:evil()',
      productName: 'Keyflow<b>',
    });
    expect(verifyEmail.html).not.toContain('<script>x</script>');
    expect(verifyEmail.html).not.toContain('href="javascript:evil()"');
  });

  it('enforces ModuleScopeGuard + operations:read on OsController.commandCenter', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, OsController) ?? [];
    expect(guards).toContain(ModuleScopeGuard);
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, OsController.prototype.commandCenter);
    expect(scope).toEqual({ module: 'operations', minLevel: 'read' });
  });

  it('issues PKCE S256 code_challenge in GoogleDriveService.getAuthUrl and binds codeVerifier to single-use state', () => {
    const origId = process.env.GOOGLE_CLIENT_ID;
    const origSecret = process.env.GOOGLE_STATE_SECRET;
    const origRedirect = process.env.DRIVE_REDIRECT_URI;
    try {
      process.env.GOOGLE_CLIENT_ID = 'google_client_test';
      process.env.GOOGLE_STATE_SECRET = 'drive_state_secret_test_0123456789';
      process.env.DRIVE_REDIRECT_URI = 'https://app.example.com/api/drive/callback';
      const drive = new GoogleDriveService({ client: {} } as never);
      const url = new URL(drive.getAuthUrl('biz_1'));

      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('code_challenge')?.length).toBeGreaterThan(20);
      const state = url.searchParams.get('state')!;
      const verified = drive.verifyState(state);
      expect(verified?.businessId).toBe('biz_1');
      expect(verified?.codeVerifier?.length).toBeGreaterThan(20);
      // Single-use state replay fails
      expect(drive.verifyState(state)).toBeNull();
    } finally {
      process.env.GOOGLE_CLIENT_ID = origId;
      process.env.GOOGLE_STATE_SECRET = origSecret;
      process.env.DRIVE_REDIRECT_URI = origRedirect;
    }
  });

  it('persists and hydrates BlueprintOnboardingService transcripts across Redis restarts (R57)', async () => {
    const store = new Map<string, string>();
    const fakeRedis = {
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      setex: vi.fn(async (k: string, _ttl: number, v: string) => {
        store.set(k, v);
      }),
      del: vi.fn(async (k: string) => {
        store.delete(k);
      }),
    };
    const blueprint = {
      schemaVersion: 1,
      identity: {},
      operatingModel: {},
      goals: {},
      constraints: {},
      brand: {},
      customerModel: {},
      financials: {},
      intelligence: {},
      workflowModel: {},
      aiPreferences: {},
      confidenceScores: {},
      completeness: 0,
      updatedAt: '2026-12-30T00:00:00.000Z',
    };
    const bpSvc = {
      getBlueprint: vi.fn(async () => blueprint),
      updateBlueprint: vi.fn(async () => blueprint),
      checkThreePillarMinimum: vi.fn(() => false),
    };
    const aiUsage = { trackAndComplete: vi.fn(async () => ({ content: 'Tell me about your services.' })) };

    const podA = new BlueprintOnboardingService(bpSvc as never, aiUsage as never, fakeRedis as never);
    await podA.chat('biz_r57', 'user_1', 'We run a design studio');
    expect(fakeRedis.setex).toHaveBeenCalledTimes(1);

    // Simulate restart / different pod with empty in-memory cache
    const podB = new BlueprintOnboardingService(bpSvc as never, aiUsage as never, fakeRedis as never);
    const history = await podB.getHistory('biz_r57', 'user_1');
    expect(history.messages).toEqual([
      { role: 'user', content: 'We run a design studio' },
      { role: 'assistant', content: 'Tell me about your services.' },
    ]);

    podB.reset('biz_r57', 'user_1');
    expect(fakeRedis.del).toHaveBeenCalledTimes(1);
  });
});
