/**
 * ATLAS-E4 (packet Claude-RSCH-20261217-E4-r2, AC-2 and testPlan "Server unit"): the split-payer
 * and association calculator routes refuse bad input with 400, never 500 and never a truncated
 * answer.
 *
 *   - SplitPayerDto: integer total, nested rule validated field by field (integers, bps range,
 *     remainderTo enum), stray rule fields stripped by the whitelist.
 *   - The controller maps the engine's typed SplitPayerDuesInputError to BadRequestException.
 */
import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { AssociationStandingDto, SplitPayerDto } from './dto/reusable-capabilities.dto';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { CapabilityAiToolsService } from './capability-ai-tools.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';

const RULE = {
  primaryPayerId: 'payer-1',
  primaryPayerLabel: 'Corporate Plan',
  secondaryPayerId: 'client-1',
  secondaryPayerLabel: 'Client',
  primaryCoverageBps: 8000,
};

function errorsFor(body: Record<string, unknown>): string[] {
  const dto = plainToInstance(SplitPayerDto, body);
  const out: string[] = [];
  const walk = (errs: ReturnType<typeof validateSync>, prefix: string) => {
    for (const e of errs) {
      if (e.constraints) out.push(`${prefix}${e.property}`);
      if (e.children && e.children.length > 0) walk(e.children, `${prefix}${e.property}.`);
    }
  };
  walk(validateSync(dto, { whitelist: true }), '');
  return out;
}

function controller(): ReusableCapabilitiesController {
  const prisma = { client: {} };
  return new ReusableCapabilitiesController(prisma as never, new NonPhiBoundaryService());
}

describe('ATLAS-E4 split-payer calculator routes (AC-2)', () => {
  it('accepts a valid body, with optional amounts null or absent', () => {
    expect(errorsFor({ totalMinor: 120_000, rule: RULE })).toEqual([]);
    expect(
      errorsFor({
        totalMinor: 120_000,
        rule: { ...RULE, deductibleRemainingMinor: 15_000, primaryCapMinor: null, remainderTo: 'SECONDARY' },
      }),
    ).toEqual([]);
  });

  const refused: Array<[string, Record<string, unknown>, string]> = [
    ['a fractional total', { totalMinor: 100.7, rule: RULE }, 'totalMinor'],
    ['a negative total', { totalMinor: -1, rule: RULE }, 'totalMinor'],
    ['a total above MAX_SAFE_INTEGER', { totalMinor: Number.MAX_SAFE_INTEGER + 2, rule: RULE }, 'totalMinor'],
    ['a string bps', { totalMinor: 100, rule: { ...RULE, primaryCoverageBps: '8000' } }, 'rule.primaryCoverageBps'],
    ['bps above 10000', { totalMinor: 100, rule: { ...RULE, primaryCoverageBps: 10_001 } }, 'rule.primaryCoverageBps'],
    ['a fractional deductible', { totalMinor: 100, rule: { ...RULE, deductibleRemainingMinor: 1.5 } }, 'rule.deductibleRemainingMinor'],
    ['a negative cap', { totalMinor: 100, rule: { ...RULE, primaryCapMinor: -1 } }, 'rule.primaryCapMinor'],
    ['an unknown remainderTo', { totalMinor: 100, rule: { ...RULE, remainderTo: 'CLIENT' } }, 'rule.remainderTo'],
    ['a rule without payer ids', { totalMinor: 100, rule: { primaryCoverageBps: 8000 } }, 'rule.primaryPayerId'],
    ['a missing rule', { totalMinor: 100 }, 'rule'],
  ];
  it.each(refused)('refuses %s in the DTO', (_label, body, field) => {
    expect(errorsFor(body)).toContain(field);
  });

  it('maps an engine refusal that reaches the controller to 400', () => {
    const ctrl = controller();
    const bad = plainToInstance(SplitPayerDto, { totalMinor: 100, rule: { ...RULE, primaryCoverageBps: 10_001 } });
    expect(() => ctrl.splitPayer(bad)).toThrow(BadRequestException);
    const fractional = plainToInstance(SplitPayerDto, { totalMinor: 100.5, rule: RULE });
    expect(() => ctrl.splitPayer(fractional)).toThrow(BadRequestException);
  });

  it('still answers valid input (80% of 500.00 -> 400.00 / 100.00)', () => {
    const out = controller().splitPayer(plainToInstance(SplitPayerDto, { totalMinor: 50_000, rule: RULE }));
    expect(out.primaryShareMinor).toBe(40_000);
    expect(out.secondaryShareMinor).toBe(10_000);
  });

  it('association standing: fractional grace days refused by the DTO; NaN grace from a direct call answers 400', async () => {
    const dto = plainToInstance(AssociationStandingDto, {
      member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' },
      graceDays: 1.5,
    });
    expect(validateSync(dto).map((e) => e.property)).toContain('graceDays');
    await expect(
      controller().associationStanding({
        member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' },
        graceDays: Number.NaN,
        asOfIso: '2026-12-17T12:00:00Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('association standing: a member paid through the as-of day is ACTIVE and may vote', async () => {
    const out = await controller().associationStanding({
      member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' },
      asOfIso: '2026-12-17T12:00:00Z',
    });
    expect(out.standing.standing).toBe('ACTIVE');
    expect(out.standing.votingEligible).toBe(true);
  });

  it('association standing reads "today" in the business time zone (AC-8)', async () => {
    const prisma = {
      client: { business: { findUnique: vi.fn(async () => ({ timezone: 'America/Port_of_Spain' })) } },
    };
    const ctrl = new ReusableCapabilitiesController(prisma as never, new NonPhiBoundaryService());
    // 03:59Z on the 18th is 23:59 on the 17th in Port of Spain: still the paid-through day.
    const out = await ctrl.associationStanding(
      { member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' }, asOfIso: '2026-12-18T03:59:00Z' },
      'biz_1',
    );
    expect(out.timeZone).toBe('America/Port_of_Spain');
    expect(out.standing.standing).toBe('ACTIVE');
    const utc = await controller().associationStanding({
      member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' },
      asOfIso: '2026-12-18T03:59:00Z',
    });
    expect(utc.standing.standing).toBe('GRACE_PERIOD');
  });

  it('KEY tools: a refused input comes back as { error: { code } }; standing uses the business time zone', async () => {
    const prisma = {
      client: { business: { findUnique: vi.fn(async () => ({ timezone: 'America/Port_of_Spain' })) } },
    };
    const nonPhi = new NonPhiBoundaryService();
    const tools = new CapabilityAiToolsService(
      prisma as never,
      nonPhi,
      new WorkspaceCapabilityStoreService(prisma as never, nonPhi),
    );
    const refused = await tools.execute('biz_1', 'cap_split_payer_calculate', { totalMinor: 100.5, rule: RULE });
    expect(refused).toEqual({ error: { code: 'TOTAL_INVALID', message: expect.any(String) } });
    const standing = (await tools.execute('biz_1', 'cap_association_standing', {
      member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' },
      asOfIso: '2026-12-18T03:59:00Z',
    })) as { standing: { standing: string } };
    expect(standing.standing.standing).toBe('ACTIVE');
    const badGrace = await tools.execute('biz_1', 'cap_association_standing', {
      member: { memberId: 'm-1', tierCode: 'T', duesPaidThrough: '2026-12-17' },
      graceDays: 'x',
    });
    expect(badGrace).toEqual({ error: { code: 'GRACE_DAYS_INVALID', message: expect.any(String) } });
  });
});
