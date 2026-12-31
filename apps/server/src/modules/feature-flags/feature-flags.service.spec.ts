import { describe, it, expect, vi } from 'vitest';
import { FeatureFlagsService } from './feature-flags.service';

describe('SEC-SWEEP-1 FeatureFlagsService: seeding, case-insensitive bypass & unknown-flag fail-closed', () => {
  it('evaluates bypass emails case-insensitively and returns exists=false for unknown keys', async () => {
    const prisma = {
      client: {
        featureFlag: {
          upsert: vi.fn().mockResolvedValue({}),
          findUnique: vi.fn().mockImplementation(async ({ where }: { where: { key: string } }) => {
            if (where.key === 'nav.workspaces.seo') {
              return {
                id: 'ff_1',
                key: 'nav.workspaces.seo',
                label: 'SEO',
                category: 'Workspaces',
                comingSoon: true,
                bypassEmails: ['keyflowos.tt@gmail.com'],
                createdAt: new Date(),
                updatedAt: new Date(),
              };
            }
            return null;
          }),
          findMany: vi.fn().mockResolvedValue([]),
        },
      },
    };

    const service = new FeatureFlagsService(prisma as never);

    const ownerCheck = await service.hasBypass('nav.workspaces.seo', '  KEYFLOWOS.TT@GMAIL.COM ');
    expect(ownerCheck).toEqual({ exists: true, comingSoon: true, bypass: true });

    const strangerCheck = await service.hasBypass('nav.workspaces.seo', 'stranger@example.com');
    expect(strangerCheck).toEqual({ exists: true, comingSoon: true, bypass: false });

    const missingCheck = await service.hasBypass('nav.nonexistent', 'keyflowos.tt@gmail.com');
    expect(missingCheck).toEqual({ exists: false, comingSoon: false, bypass: false });
  });
});
