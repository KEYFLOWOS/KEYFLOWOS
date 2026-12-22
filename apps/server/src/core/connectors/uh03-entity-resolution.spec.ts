/**
 * UH-03 Proof Suite — 240-Pair Adversarial Fellegi-Sunter Precision/Recall Benchmark,
 * 1,000-Trial E10 Property Proofs, and 10-Way Concurrent Webhook Race Proof (LLM_DISABLED=1).
 */
import { describe, expect, it, vi } from 'vitest';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import {
  checkProperty,
  evaluateEntityResolution,
  normalizeCanonicalEmail,
  normalizePhoneE164,
  scoreEntityPair,
  type EntityRecord,
} from '@keyflow/shared';
import type { PrismaService } from '../prisma/prisma.service';
import { EntityResolutionService } from './entity-resolution.service';

describe('UH-03 — 240-Pair Adversarial Entity Resolution Benchmark (Precision >= 99.5%, Recall >= 95%)', () => {
  it('achieves 100% precision (0 false merges across 120 hard negative controls) and >= 95% recall across 120 true positives', () => {
    const truePositives: Array<{ a: EntityRecord; b: EntityRecord; label: string }> = [];
    const trueNegatives: Array<{ a: EntityRecord; b: EntityRecord; label: string }> = [];

    // 120 True Positive pairs across 6 real-world categories (20 each)
    for (let i = 0; i < 20; i++) {
      const suffix = String(1000 + i);
      // Cat 1: Caribbean/TT E.164 phone variants (+1 (868) vs 868- vs 7-digit local vs whatsapp:)
      truePositives.push({
        label: `tt_phone_${i}`,
        a: { id: `tp1_${i}`, firstName: 'Andre', lastName: `Persad${i}`, phone: `+1 (868) 555-${suffix}` },
        b: { id: `tp1b_${i}`, firstName: 'Andre', lastName: `Persad${i}`, phone: i % 2 === 0 ? `555-${suffix}` : `868555${suffix}` },
      });
      // Cat 2: Gmail dot & +tag alias canonicalization
      truePositives.push({
        label: `gmail_alias_${i}`,
        a: { id: `tp2_${i}`, firstName: 'Keisha', lastName: `Joseph${i}`, email: `k.joseph${i}+billing@gmail.com` },
        b: { id: `tp2b_${i}`, firstName: 'Keisha', lastName: `Joseph${i}`, email: `kjoseph${i}@googlemail.com` },
      });
      // Cat 3: Swapped/titled full name + E.164 phone
      truePositives.push({
        label: `titled_name_${i}`,
        a: { id: `tp3_${i}`, fullName: `Dr. Devon Baptiste${i}`, phone: `whatsapp:+1868620${suffix}` },
        b: { id: `tp3b_${i}`, fullName: `Baptiste${i}, Devon`, phone: `868-620-${suffix}` },
      });
      // Cat 4: Legal suffix stripping (Ltd vs Limited) + canonical email
      truePositives.push({
        label: `company_suffix_${i}`,
        a: { id: `tp4_${i}`, firstName: 'Ramesh', lastName: `Maharaj${i}`, companyName: `Island Trade ${i} Ltd.`, email: `ramesh${i}@islandtrade.tt` },
        b: { id: `tp4b_${i}`, firstName: 'Ramesh', lastName: `Maharaj${i}`, companyName: `Island Trade ${i} Limited`, email: `RAMESH${i}@islandtrade.tt` },
      });
      // Cat 5: Minor typo in first name + matching E.164 phone
      truePositives.push({
        label: `typo_phone_${i}`,
        a: { id: `tp5_${i}`, firstName: 'Nadia', lastName: `Williams${i}`, phone: `+1868740${suffix}` },
        b: { id: `tp5b_${i}`, firstName: 'Nadya', lastName: `Williams${i}`, phone: `1868740${suffix}` },
      });
      // Cat 6: Deterministic provider externalId match
      truePositives.push({
        label: `ext_id_${i}`,
        a: { id: `tp6_${i}`, source: 'whatsapp', externalId: `wa_${i}`, firstName: 'Client' },
        b: { id: `tp6b_${i}`, source: 'whatsapp', externalId: `wa_${i}`, firstName: 'Client Updated' },
      });
    }

    // 120 Adversarial Negative Controls (0 false merges allowed!)
    for (let i = 0; i < 30; i++) {
      const suffix = String(2000 + i);
      // Neg 1: Father & Son with identical name + shared home phone, distinct DOB
      trueNegatives.push({
        label: `father_son_${i}`,
        a: { id: `tn1_${i}`, firstName: 'Michael', lastName: `Thomas${i}`, phone: `+1868622${suffix}`, dateOfBirth: '1965-04-12' },
        b: { id: `tn1b_${i}`, firstName: 'Michael', lastName: `Thomas${i}`, phone: `+1868622${suffix}`, dateOfBirth: '1994-09-20' },
      });
      // Neg 2: Spouses/Siblings sharing a family email with distinct first names
      trueNegatives.push({
        label: `shared_family_email_${i}`,
        a: { id: `tn2_${i}`, firstName: 'John', lastName: `Singh${i}`, email: `singhfamily${i}@gmail.com` },
        b: { id: `tn2b_${i}`, firstName: 'Mary', lastName: `Singh${i}`, email: `singhfamily${i}@gmail.com` },
      });
      // Neg 3: Coworkers at the same company domain with same surname
      trueNegatives.push({
        label: `coworkers_${i}`,
        a: { id: `tn3_${i}`, firstName: 'Alice', lastName: `Charles${i}`, email: `alice@caribcorp${i}.tt`, companyName: `CaribCorp ${i} Ltd` },
        b: { id: `tn3b_${i}`, firstName: 'Brian', lastName: `Charles${i}`, email: `brian@caribcorp${i}.tt`, companyName: `CaribCorp ${i} Limited` },
      });
    }
    for (let i = 0; i < 15; i++) {
      const suffix = String(3000 + i);
      // Neg 4: Distinct legal entities with conflicting tax IDs
      trueNegatives.push({
        label: `distinct_tax_${i}`,
        a: { id: `tn4_${i}`, firstName: 'David', lastName: `Ali${i}`, companyName: `Apex ${i} Ltd`, taxId: `BIR-100${i}` },
        b: { id: `tn4b_${i}`, firstName: 'David', lastName: `Ali${i}`, companyName: `Apex ${i} Limited`, taxId: `BIR-999${i}` },
      });
      // Neg 5: D-211 cross-country trailing-7-digit lookalike phones (TT +1868 vs Guyana +592 / UK +44)
      trueNegatives.push({
        label: `cross_country_phone_${i}`,
        a: { id: `tn5_${i}`, firstName: 'Carlos', lastName: `Gomes${i}`, phone: `+1868555${suffix}` },
        b: { id: `tn5b_${i}`, firstName: 'Carlos', lastName: `Gomes${i}`, phone: i % 2 === 0 ? `+592555${suffix}` : `+44868555${suffix}` },
      });
    }

    expect(truePositives).toHaveLength(120);
    expect(trueNegatives).toHaveLength(120);

    let tpAutoLinked = 0;
    for (const pair of truePositives) {
      const evalRes = evaluateEntityResolution(pair.a, [pair.b], { defaultCountryCode: '1868' });
      if (evalRes.decision === 'AUTO_LINK') tpAutoLinked += 1;
    }

    let falseMerges = 0;
    const falseMergeLabels: string[] = [];
    for (const pair of trueNegatives) {
      const evalRes = evaluateEntityResolution(pair.a, [pair.b], { defaultCountryCode: '1868' });
      if (evalRes.decision === 'AUTO_LINK') {
        falseMerges += 1;
        falseMergeLabels.push(pair.label);
      }
    }

    const precision = tpAutoLinked / (tpAutoLinked + falseMerges);
    const recall = tpAutoLinked / truePositives.length;

    expect(falseMergeLabels).toEqual([]);
    expect(falseMerges).toBe(0);
    expect(precision).toBeGreaterThanOrEqual(0.995);
    expect(recall).toBeGreaterThanOrEqual(0.95);
  });

  it('1,000-trial E10 property proof: E.164 & email canonicalization idempotency, bounded posterior, and contradiction veto invariance', () => {
    const summary = checkProperty(
      (rng) => ({
        local7: `${rng.int(200, 999)}${rng.int(1000, 9999)}`,
        emailLocal: `user.${rng.int(1, 500)}+tag${rng.int(1, 9)}`,
        taxA: `TAX${rng.int(1000, 4999)}`,
        taxB: `TAX${rng.int(5000, 9999)}`,
      }),
      (s) => {
        // E.164 normalization is strictly idempotent
        const p1 = normalizePhoneE164(s.local7, '1868');
        if (!p1.e164) return false;
        const p2 = normalizePhoneE164(p1.e164, '1868');
        if (p1.e164 !== p2.e164) return false;

        // Canonical email normalization is strictly idempotent
        const e1 = normalizeCanonicalEmail(`${s.emailLocal}@gmail.com`);
        if (!e1.canonical) return false;
        const e2 = normalizeCanonicalEmail(e1.canonical);
        if (e1.canonical !== e2.canonical) return false;

        // Contradictory taxId ALWAYS blocks AUTO_LINK and stays inside [0, 1]
        const scored = scoreEntityPair(
          { email: e1.canonical, phone: p1.e164, firstName: 'Sam', lastName: 'Lee', taxId: s.taxA },
          { id: 'c1', email: e1.canonical, phone: p1.e164, firstName: 'Sam', lastName: 'Lee', taxId: s.taxB },
        );
        if (scored.posterior < 0 || scored.posterior > 1) return false;
        const decision = evaluateEntityResolution(
          { email: e1.canonical, phone: p1.e164, firstName: 'Sam', lastName: 'Lee', taxId: s.taxA },
          [{ id: 'c1', email: e1.canonical, phone: p1.e164, firstName: 'Sam', lastName: 'Lee', taxId: s.taxB }],
        );
        return decision.decision !== 'AUTO_LINK';
      },
      { trials: 1000, seed: 2026122220, name: 'uh03-entity-resolution-1000-trials' },
    );

    expect(summary.passed).toBe(true);
    expect(summary.trials).toBe(1000);
  });
});

describe('UH-03 — Live EntityResolutionService 10-Way Race Proof & 3-Tier Integration', () => {
  it('10-way concurrent webhook race for same new WhatsApp phone creates EXACTLY 1 contact (0 duplicates, 0 unhandled P2002)', async () => {
    const contacts: Array<{
      id: string;
      businessId: string;
      email: string | null;
      emailNormalized: string | null;
      phone: string | null;
      phoneNormalized: string | null;
      firstName: string | null;
      lastName: string | null;
      companyName: string | null;
      deletedAt: null;
      createdAt: Date;
    }> = [];
    let createCalls = 0;

    const prismaMock = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({ country: 'Trinidad and Tobago' })),
        },
        contactExternalMapping: {
          findUnique: vi.fn(async () => null),
          upsert: vi.fn(async () => ({})),
        },
        contact: {
          findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
            if (where.phoneNormalized === null && where.phone) {
              return contacts.find((c) => c.phone === where.phone) ?? null;
            }
            return null;
          }),
          findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
            if (where.businessId) {
              return contacts.map((c) => ({ ...c }));
            }
            return [];
          }),
          findUnique: vi.fn(async ({ where }: { where: { id: string } }) => contacts.find((c) => c.id === where.id) ?? null),
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
            // Simulate realistic async DB latency so unserialized concurrent calls WOULD race!
            await new Promise((r) => setTimeout(r, 8));
            createCalls += 1;
            const row = {
              id: `contact_${createCalls}`,
              businessId: String(data.businessId),
              email: (data.email as string | null) ?? null,
              emailNormalized: (data.emailNormalized as string | null) ?? null,
              phone: (data.phone as string | null) ?? null,
              phoneNormalized: (data.phoneNormalized as string | null) ?? null,
              firstName: (data.firstName as string | null) ?? null,
              lastName: (data.lastName as string | null) ?? null,
              companyName: (data.companyName as string | null) ?? null,
              deletedAt: null,
              createdAt: new Date(),
            };
            contacts.push(row);
            return row;
          }),
          update: vi.fn(async () => ({})),
        },
      },
    } as unknown as PrismaService;

    const eventsMock = { emit: vi.fn() } as unknown as EventEmitter2;
    const svc = new EntityResolutionService(prismaMock, eventsMock);

    // Fire 10 simultaneous webhooks using different spellings of the SAME Trinidad & Tobago number!
    const phoneSpellings = [
      '+1 (868) 555-7788',
      '868-555-7788',
      '18685557788',
      '555-7788',
      'whatsapp:+18685557788',
      '+18685557788',
      '(868) 555 7788',
      '8685557788',
      '1-868-555-7788',
      '5557788',
    ];

    const results = await Promise.all(
      phoneSpellings.map((phone, idx) =>
        svc.resolveContact('biz_1', {
          source: idx % 2 === 0 ? 'whatsapp' : 'crm',
          phone,
          firstName: 'Marcus',
          lastName: 'Reyes',
        }),
      ),
    );

    expect(createCalls).toBe(1);
    expect(contacts).toHaveLength(1);
    const uniqueIds = new Set(results.map((r) => r.contactId));
    expect(uniqueIds.size).toBe(1);
    expect(results.filter((r) => r.isNew)).toHaveLength(1);
  });

  it('auto-links Gmail alias via Fellegi-Sunter and routes name+company-only match to HUMAN_REVIEW', async () => {
    const emitted: Array<{ event: string; payload: unknown }> = [];
    const existingContacts = [
      {
        id: 'c_gmail',
        email: 'jdoe@gmail.com',
        phone: null,
        firstName: 'Jane',
        lastName: 'Doe',
        companyName: null,
      },
      {
        id: 'c_review',
        email: null,
        phone: null,
        firstName: 'Ravi',
        lastName: 'Narayan',
        companyName: 'Atlantic Supply Limited',
      },
    ];

    const prismaMock = {
      client: {
        business: { findUnique: vi.fn(async () => ({ country: 'TT' })) },
        contactExternalMapping: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({})) },
        contact: {
          findFirst: vi.fn(async () => null),
          findMany: vi.fn(async () => existingContacts),
          findUnique: vi.fn(async ({ where }: { where: { id: string } }) => existingContacts.find((c) => c.id === where.id) ?? null),
          create: vi.fn(async () => ({ id: 'c_new_review' })),
          update: vi.fn(async () => ({})),
        },
      },
    } as unknown as PrismaService;

    const eventsMock = {
      emit: vi.fn((event: string, payload: unknown) => {
        emitted.push({ event, payload });
      }),
    } as unknown as EventEmitter2;

    const svc = new EntityResolutionService(prismaMock, eventsMock);

    // 1. Gmail dot+plus alias auto-links cleanly via Fellegi-Sunter!
    const linked = await svc.resolveContact('biz_1', {
      source: 'gmail',
      email: 'j.doe+invoices@gmail.com',
      firstName: 'Jane',
      lastName: 'Doe',
    });
    expect(linked.contactId).toBe('c_gmail');
    expect(linked.matchedOn).toBe('fellegi_sunter');
    expect(linked.decision).toBe('AUTO_LINK');
    expect(linked.confidence).toBeGreaterThanOrEqual(0.95);

    // 2. Name + Company only (no email/phone) routes to HUMAN_REVIEW without silent auto-merge!
    const reviewed = await svc.resolveContact('biz_1', {
      source: 'csv',
      firstName: 'Ravi',
      lastName: 'Narayan',
      companyName: 'Atlantic Supply Ltd',
    });
    expect(reviewed.decision).toBe('HUMAN_REVIEW');
    expect(reviewed.reviewCandidates?.length).toBeGreaterThanOrEqual(1);
    expect(emitted.some((e) => e.event === 'entity.resolution.review_required')).toBe(true);
  });
});
