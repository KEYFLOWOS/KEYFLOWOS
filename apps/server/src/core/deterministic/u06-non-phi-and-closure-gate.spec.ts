import { describe, it, expect, vi } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import { NonPhiBoundaryService } from '../capabilities/non-phi-boundary.service';

const SERVER_SRC = path.resolve(__dirname, '..', '..');

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) walkTs(full, out);
    else if (full.endsWith('.ts') && !full.endsWith('.spec.ts') && !full.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('U06 (Defect D-01) & U02/U00 Execution Closure Anti-Bypass Gate', () => {
  describe('U06: NonPhiBoundaryService fail-closed invariants', () => {
    it('NEGATIVE CONTROL: fails CLOSED to NON_PHI_PRACTICE when DB lookup throws', async () => {
      const svc = new NonPhiBoundaryService();
      const brokenPrisma = {
        business: {
          findUnique: vi.fn().mockRejectedValue(new Error('P1001: database unreachable')),
        },
      };
      const mode = await svc.resolveBusinessComplianceMode(brokenPrisma, 'biz_clinic_1');
      expect(mode).toBe('NON_PHI_PRACTICE');
      expect(() =>
        svc.assertPayloadAllowed({ diagnosis: 'Hypertension ICD-10 I10' }, mode, {
          businessId: 'biz_clinic_1',
          surface: 'test.db_outage',
        }),
      ).toThrow(UnprocessableEntityException);
    });

    it('NEGATIVE CONTROL: fails CLOSED to NON_PHI_PRACTICE when business row or businessId is missing', async () => {
      const svc = new NonPhiBoundaryService();
      const emptyPrisma = {
        business: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      };
      expect(await svc.resolveBusinessComplianceMode(emptyPrisma, 'biz_unknown')).toBe('NON_PHI_PRACTICE');
      expect(await svc.resolveBusinessComplianceMode(emptyPrisma, '')).toBe('NON_PHI_PRACTICE');
      expect(await svc.resolveBusinessComplianceMode(null, 'biz_1')).toBe('NON_PHI_PRACTICE');
    });

    it('NEGATIVE CONTROL: cannot downgrade a NON_PHI archetype to STANDARD via explicitMode', () => {
      const svc = new NonPhiBoundaryService();
      expect(svc.resolveComplianceMode('medical_distribution', 'STANDARD')).toBe('NON_PHI_PRACTICE');
      expect(svc.resolveComplianceMode('clinic', 'STANDARD')).toBe('NON_PHI_PRACTICE');
      expect(svc.resolveComplianceMode('audiology_practice_non_phi', 'STANDARD')).toBe('NON_PHI_PRACTICE');
    });

    it('returns STANDARD for verified non-medical businesses with explicit STANDARD compliance', async () => {
      const svc = new NonPhiBoundaryService();
      const salonPrisma = {
        business: {
          findUnique: vi.fn().mockResolvedValue({
            archetype: 'SALON',
            complianceData: { complianceMode: 'STANDARD' },
          }),
        },
      };
      expect(await svc.resolveBusinessComplianceMode(salonPrisma, 'biz_salon_1')).toBe('STANDARD');
    });

    it('STATIC MUTATION GUARD: NonPhiBoundaryService catch block never falls back to STANDARD', () => {
      const src = fs.readFileSync(
        path.join(SERVER_SRC, 'core', 'capabilities', 'non-phi-boundary.service.ts'),
        'utf8',
      );
      const catchBlock = src.slice(src.indexOf('} catch (err: unknown)'));
      expect(catchBlock).toContain("return 'NON_PHI_PRACTICE'");
      expect(catchBlock).not.toContain("return 'STANDARD'");
    });
  });

  describe('U00 / U02: Source-Code Execution Closure Anti-Bypass Census', () => {
    it('U02: InvoiceWorkflowService remains the sole authorized invoice status transition writer', () => {
      const modulesDir = path.join(SERVER_SRC, 'modules');
      const files = walkTs(modulesDir);
      const offenders: string[] = [];
      const rawStatusWrite = /\.invoice\.update\s*\(\s*\{[\s\S]{0,220}?data\s*:\s*\{[\s\S]{0,120}?\bstatus\s*:/g;

      for (const file of files) {
        const rel = path.relative(modulesDir, file).split(path.sep).join('/');
        if (rel === 'commerce/invoice-workflow.service.ts') continue;
        const src = fs.readFileSync(file, 'utf8');
        if (rawStatusWrite.test(src)) {
          offenders.push(rel);
        }
        rawStatusWrite.lastIndex = 0;
      }

      expect(offenders).toEqual([]);
    });

    it('NEGATIVE CONTROL: rawStatusWrite regex catches a synthetic unguarded prisma.invoice.update status flip', () => {
      const syntheticBypass = `await this.prisma.client.invoice.update({ where: { id }, data: { status: 'PAID' } });`;
      const rawStatusWrite = /\.invoice\.update\s*\(\s*\{[\s\S]{0,220}?data\s*:\s*\{[\s\S]{0,120}?\bstatus\s*:/g;
      expect(rawStatusWrite.test(syntheticBypass)).toBe(true);
    });
  });
});
