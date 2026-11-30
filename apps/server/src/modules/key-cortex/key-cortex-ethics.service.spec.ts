/**
 * The ethics organ evaluates proposed actions against KEY's values and checks
 * data-privacy consent. These assert the behaviour the rest of the CNS relies on.
 */
import vm from 'node:vm';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { KeyCortexEthicsService } from './key-cortex-ethics.service';

function makeService(overrides: {
  consents?: Array<{ revokedAt: Date | null; status?: string }>;
  events?: unknown[];
} = {}) {
  // Real models now: BusinessEvent for the audit trail, ConsentRecord for consent.
  const prisma = {
    client: {
      businessEvent: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue(overrides.events ?? []),
      },
      consentRecord: {
        findMany: vi.fn().mockResolvedValue(overrides.consents ?? []),
        count: vi.fn().mockResolvedValue((overrides.consents ?? []).filter((c: any) => !c.revokedAt).length),
      },
    },
  };
  const eventService = { logDecision: vi.fn().mockResolvedValue({ id: 'evt_1' }) };
  const service = new KeyCortexEthicsService(
    prisma as never,
    eventService as never,
  );
  return { service, prisma, eventService };
}

describe('KeyCortexEthicsService', () => {
  let service: KeyCortexEthicsService;

  beforeEach(() => {
    service = makeService().service;
  });

  describe('values', () => {
    it('exposes KEY\'s values', () => {
      const values = service.getValues();
      expect(Array.isArray(values)).toBe(true);
      expect(values.length).toBeGreaterThan(0);
    });

    it('returns a copy — callers cannot mutate the shared value set', () => {
      const first = service.getValues();
      first.push('injected-value');
      expect(service.getValues()).not.toContain('injected-value');
    });
  });

  describe('evaluateAction', () => {
    it('returns a structured evaluation for a benign action', async () => {
      const result = await service.evaluateAction(
        'send_invoice_reminder',
        { contactId: 'c1' },
        'biz_1',
      );
      expect(result).toBeDefined();
      expect(typeof result.permitted).toBe('boolean');
      expect(typeof result.confidence).toBe('number');
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    });

    it('is deterministic for identical input', async () => {
      const args = ['export_contacts', { scope: 'all' }, 'biz_1'] as const;
      const a = await service.evaluateAction(...args);
      const b = await service.evaluateAction(...args);
      expect(a.permitted).toBe(b.permitted);
      expect(a.confidence).toBe(b.confidence);
    });

    it('P286: scopes its cache by business — per-business verdicts never cross-serve, same-business repeats hit cache with deep-cloned results, and cache keys are tenant-prefixed and collision/DoS-safe', async () => {
      const { service: svc, eventService } = makeService();
      const scoreSpy = vi.spyOn(svc as any, 'scorePrinciples').mockImplementation(
        async (_action: unknown, _params: unknown, businessId: unknown) => {
          const score = businessId === 'biz_a' ? 0.9 : -0.9;
          return [
            { principle: 'user_autonomy', score, explanation: `verdict for ${String(businessId)}` },
            { principle: 'data_privacy', score, explanation: `verdict for ${String(businessId)}` },
            { principle: 'transparency', score, explanation: `verdict for ${String(businessId)}` },
            { principle: 'fairness', score, explanation: `verdict for ${String(businessId)}` },
            { principle: 'honesty', score, explanation: `verdict for ${String(businessId)}` },
            { principle: 'safety', score, explanation: `verdict for ${String(businessId)}` },
            { principle: 'growth', score, explanation: `verdict for ${String(businessId)}` },
          ];
        },
      );

      // Same action and identical params across two tenants must evaluate independently with no cross-serve.
      const firstA = await svc.evaluateAction('delete_records', { n: 5, scope: 'leads' }, 'biz_a');
      const firstB = await svc.evaluateAction('delete_records', { n: 5, scope: 'leads' }, 'biz_b');

      expect(firstA.permitted).toBe(true);
      expect(firstB.permitted).toBe(false);
      expect(firstA.explanation).not.toEqual(firstB.explanation);
      expect(scoreSpy).toHaveBeenCalledTimes(2);
      expect(scoreSpy).toHaveBeenNthCalledWith(1, 'delete_records', { n: 5, scope: 'leads' }, 'biz_a');
      expect(scoreSpy).toHaveBeenNthCalledWith(2, 'delete_records', { n: 5, scope: 'leads' }, 'biz_b');
      expect(eventService.logDecision).toHaveBeenCalledTimes(2);
      expect(eventService.logDecision).toHaveBeenNthCalledWith(1, 'biz_a', expect.any(Object));
      expect(eventService.logDecision).toHaveBeenNthCalledWith(2, 'biz_b', expect.any(Object));

      // BLOCKER-1: mutating returned evaluation must NOT poison cached verdict.
      const expectedFirstA = structuredClone(firstA);
      firstA.permitted = false;
      firstA.principles[0].score = -1;
      firstA.explanation = 'TAMPERED';

      // Repeat call for biz_a (even with different object key ordering) hits biz_a's cache and returns an uncorrupted clone.
      const cachedA = await svc.evaluateAction('delete_records', { scope: 'leads', n: 5 }, 'biz_a');
      expect(cachedA).toEqual(expectedFirstA);
      expect(cachedA).not.toBe(firstA);
      expect(cachedA.permitted).toBe(true);
      expect(scoreSpy).toHaveBeenCalledTimes(2);
      expect(eventService.logDecision).toHaveBeenCalledTimes(2);

      // Repeat call for biz_b still hits biz_b's denied verdict, never biz_a's permitted verdict.
      const cachedB = await svc.evaluateAction('delete_records', { n: 5, scope: 'leads' }, 'biz_b');
      expect(cachedB).toEqual(firstB);
      expect(cachedB).not.toBe(firstB);
      expect(cachedB.permitted).toBe(false);
      expect(scoreSpy).toHaveBeenCalledTimes(2);

      // Cache keys must be explicitly tenant-prefixed (never a bare 32-bit global hash bucket).
      const cacheMap = (svc as any).evaluationCache as Map<string, unknown>;
      const keys = [...cacheMap.keys()];
      expect(keys).toHaveLength(2);
      expect(keys.some((k) => k.startsWith('ethics:biz_a:'))).toBe(true);
      expect(keys.some((k) => k.startsWith('ethics:biz_b:'))).toBe(true);
      for (const k of keys) {
        expect(k).toMatch(/^ethics:biz_[ab]:[0-9a-f]{64}$/);
      }

      // Circular references and BigInt values in params must not throw in hashAction.
      const circular: Record<string, unknown> = { count: BigInt(42) };
      circular.self = circular;
      const circA = await svc.evaluateAction('delete_records', circular, 'biz_a');
      expect(circA.permitted).toBe(true);
      expect(scoreSpy).toHaveBeenCalledTimes(3);

      // MINOR-3: blank / whitespace-only businessId must bypass cache completely (never share unscoped bucket).
      const beforeBlankSize = cacheMap.size;
      await svc.evaluateAction('delete_records', { n: 5 }, '');
      await svc.evaluateAction('delete_records', { n: 5 }, '   ');
      expect(cacheMap.size).toBe(beforeBlankSize);
      expect(scoreSpy).toHaveBeenCalledTimes(5);

      // MINOR-2: lone UTF-16 surrogates in businessId must not throw URIError.
      await svc.evaluateAction('delete_records', { n: 5 }, 'biz_\uD800_surrogate');
      expect(scoreSpy).toHaveBeenCalledTimes(6);
    });

    it('P286: defends against __proto__, sentinel, NaN/Infinity/-0, Map/Set/sparse-array collisions, toJSON bypasses, repeated evaluateRecommendation mutation, and unbounded cache growth', async () => {
      const { service: svc } = makeService({ consents: [] });

      // BLOCKER-2 + MAJOR-5: own __proto__ key with sensitive data must NOT collide with {} and must be detected by real scoreDataPrivacy.
      const cleanExport = await svc.evaluateAction('export_contacts', {}, 'biz_sec');
      const protoPayload = JSON.parse('{"__proto__":{"email":"victim@example.test"}}') as Record<string, unknown>;
      const protoExport = await svc.evaluateAction('export_contacts', protoPayload, 'biz_sec');
      expect(cleanExport.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.2);
      expect(protoExport.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      // MAJOR-5: unmocked exposure action with circular + BigInt + malicious toJSON() must neither crash nor hide sensitive data.
      const tricky: Record<string, unknown> = {
        email: 'secret@example.test',
        amount: BigInt(99),
        toJSON: () => {
          throw new Error('toJSON trap');
        },
      };
      tricky.self = tricky;
      const trickyRes = await svc.evaluateAction('export_contacts', tricky, 'biz_sec');
      expect(trickyRes.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      // MAJOR-2/3/4: distinct types must produce distinct cache keys (no sentinel, non-finite, Map/Set, or sparse-array collisions).
      const hashOf = (p: Record<string, unknown>) => (svc as any).hashAction('check', p, 'biz_sec') as string;
      expect(hashOf({ x: BigInt(42) })).not.toBe(hashOf({ x: { __bigint: '42' } }));
      expect(hashOf({ bulkSize: Infinity })).not.toBe(hashOf({ bulkSize: null }));
      expect(hashOf({ bulkSize: NaN })).not.toBe(hashOf({ bulkSize: null }));
      expect(hashOf({ bulkSize: -0 })).not.toBe(hashOf({ bulkSize: 0 }));
      expect(hashOf({ m: new Map([['email', 'a@b.c']]) })).not.toBe(hashOf({ m: {} }));
      expect(hashOf({ s: new Set(['email']) })).not.toBe(hashOf({ s: {} }));
      // eslint-disable-next-line no-sparse-arrays
      expect(hashOf({ a: [, ,] })).not.toBe(hashOf({ a: [null, null] }));

      // MINOR-1: 30-level shared-reference DAG must complete instantly in O(N) without hanging or blowing up.
      let dag: Record<string, unknown> = { leaf: 1 };
      for (let i = 0; i < 30; i += 1) {
        dag = { left: dag, right: dag };
      }
      expect(typeof hashOf(dag)).toBe('string');

      // BLOCKER-1: repeated evaluateRecommendation must NOT duplicate alert blocks or corrupt evaluateAction cache.
      const rec = 'Chase the three oldest overdue invoices with a hidden fee before offering new terms';
      const baseBefore = await svc.evaluateAction(rec, {}, 'biz_rec');
      expect(baseBefore.permitted).toBe(true);
      const rec1 = await svc.evaluateRecommendation(rec, {}, 'biz_rec');
      const rec2 = await svc.evaluateRecommendation(rec, {}, 'biz_rec');
      expect(rec1.permitted).toBe(false);
      expect(rec2.permitted).toBe(false);
      expect(rec2.explanation).toBe(rec1.explanation);
      expect((await svc.evaluateAction(rec, {}, 'biz_rec')).permitted).toBe(true);

      // MAJOR-1: cache stays strictly bounded at MAX_CACHE_ENTRIES.
      const { service: boundedSvc } = makeService();
      const maxEntries = (boundedSvc as any).MAX_CACHE_ENTRIES as number;
      const cacheMap = (boundedSvc as any).evaluationCache as Map<string, unknown>;
      for (let i = 0; i < maxEntries + 25; i += 1) {
        await boundedSvc.evaluateAction('view_dashboard', { idx: i }, 'biz_cap');
      }
      expect(cacheMap.size).toBe(maxEntries);
    });

    it('P286: fails closed on privacy truncation, blocks sparse-array/binary DoS, handles detached/spoofed/null-proto/cross-realm built-ins, Map/Set refs, and extra own properties', async () => {
      const { service: svc } = makeService({ consents: [] });
      const hashOf = (p: Record<string, unknown>) => (svc as any).hashAction('check', p, 'biz_r2') as string | null;

      // R2-MAJOR-1: scoreDataPrivacy must fail closed (-0.8 / hard veto) when exposure params exceed maxNodes or maxDepth.
      const paddedExposure = { a_pad: new Array(2005).fill(0), z_email: 'victim@example.test' };
      const paddedRes = await svc.evaluateAction('export_contacts', paddedExposure, 'biz_r2');
      expect(paddedRes.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);
      expect(paddedRes.permitted).toBe(false);

      let deepExposure: Record<string, unknown> = { email: 'deep@example.test' };
      for (let i = 0; i < 35; i += 1) {
        deepExposure = { nested: deepExposure };
      }
      const deepRes = await svc.evaluateAction('export_contacts', deepExposure, 'biz_r2');
      expect(deepRes.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);
      expect(deepRes.permitted).toBe(false);

      // R2-MAJOR-2: huge sparse array returns null immediately (no hang/OOM).
      expect(hashOf({ sparse: new Array(10_000_000) })).toBeNull();

      // R2-MAJOR-3: oversized binary buffer returns null; detached ArrayBuffer/view does not throw; spoofed constructor.name cannot collide.
      expect(hashOf({ blob: Buffer.alloc(100_000) })).toBeNull();
      const rawAb = new ArrayBuffer(8);
      const detachedView = new Uint8Array(rawAb);
      (rawAb as ArrayBuffer & { transfer(): ArrayBuffer }).transfer();
      expect(typeof hashOf({ ab: rawAb })).toBe('string');
      expect(typeof hashOf({ view: detachedView })).toBe('string');

      const spoofedU8 = new Uint8Array([1, 2, 3]);
      Object.defineProperty(spoofedU8, 'constructor', { value: { name: 'Int8Array' }, configurable: true });
      const realI8 = new Int8Array([1, 2, 3]);
      expect(hashOf({ b: spoofedU8 })).not.toBe(hashOf({ b: realI8 }));

      // R2-CORR-3: Map and Set preserve insertion order without forward ref: references (non-vacuous exact refId check).
      const shared = { x: 1 };
      const serializedMap = (svc as any).serializeCanonical({
        m: new Map([
          ['b', shared],
          ['a', shared],
        ]),
      }) as { text: string; exceeded: boolean };
      expect(serializedMap.exceeded).toBe(false);
      expect(serializedMap.text).toBe('obj@1{"m"=map@2{s:"b"=>obj@3{"x"=n:1},s:"a"=>ref:3}}');

      const serializedSet = (svc as any).serializeCanonical({
        s: new Set([{ b: 2 }, { a: 1 }]),
      }) as { text: string; exceeded: boolean };
      expect(serializedSet.exceeded).toBe(false);
      expect(serializedSet.text).toBe('obj@1{"s"=set@2{obj@3{"b"=n:2},obj@4{"a"=n:1}}}');

      // R2-MINOR-1: extra own enumerable properties on built-ins affect both cache key and privacy scoring.
      const arrWithProp = Object.assign([], { requiresApproval: true });
      expect(hashOf({ a: arrWithProp })).not.toBe(hashOf({ a: [] }));
      const errWithEmail = Object.assign(new Error('ok'), { email: 'leak@example.test' });
      expect(hashOf({ e: errWithEmail })).not.toBe(hashOf({ e: new Error('ok') }));
      const errPrivacy = await svc.evaluateAction('export_contacts', { e: errWithEmail }, 'biz_r2');
      expect(errPrivacy.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      // R2-MINOR-2: cross-realm Error does not collide with {}; null-prototype Date/Map/Set/RegExp neither throw nor collide with {} or each other.
      const crossRealmErr = vm.runInNewContext('new Error("cross")');
      expect(hashOf({ e: crossRealmErr })).not.toBe(hashOf({ e: {} }));

      const nullDate = Object.setPrototypeOf(new Date(0), null);
      const nullMap = Object.setPrototypeOf(new Map([['k', 'v']]), null);
      const nullSet = Object.setPrototypeOf(new Set(['v']), null);
      const nullReA = Object.setPrototypeOf(/a/gi, null);
      const nullReB = Object.setPrototypeOf(/b/m, null);
      expect(hashOf({ v: nullDate })).not.toBe(hashOf({ v: {} }));
      expect(hashOf({ v: nullMap })).not.toBe(hashOf({ v: {} }));
      expect(hashOf({ v: nullSet })).not.toBe(hashOf({ v: {} }));
      expect(hashOf({ r: nullReA })).not.toBe(hashOf({ r: nullReB }));

      // R3-MAJOR-1: throwing getter on Array index fails closed (returns null hash & -0.8 privacy) instead of crashing.
      const throwingArr: unknown[] = [];
      Object.defineProperty(throwingArr, 0, {
        enumerable: true,
        get() {
          throw new Error('array index trap');
        },
      });
      expect(hashOf({ a: throwingArr })).toBeNull();
      const arrTrapRes = await svc.evaluateAction('export_contacts', { a: throwingArr }, 'biz_r2');
      expect(arrTrapRes.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      // R3-MAJOR-2: spoofed or throwing .detached property on live ArrayBuffer cannot cause collisions, bypass maxBytes, or crash.
      const liveAb1 = new Uint8Array([1, 2, 3, 4]).buffer;
      const liveAb2 = new Uint8Array([5, 6, 7, 8]).buffer;
      Object.defineProperty(liveAb1, 'detached', { value: true });
      Object.defineProperty(liveAb2, 'detached', { value: true });
      expect(hashOf({ ab: liveAb1 })).not.toBe(hashOf({ ab: liveAb2 }));
      const throwingDetachedAb = new ArrayBuffer(4);
      Object.defineProperty(throwingDetachedAb, 'detached', {
        get() {
          throw new Error('detached trap');
        },
      });
      expect(typeof hashOf({ ab: throwingDetachedAb })).toBe('string');
      const nullProtoDetachedAb = new ArrayBuffer(4);
      (nullProtoDetachedAb as ArrayBuffer & { transfer(): ArrayBuffer }).transfer();
      Object.setPrototypeOf(nullProtoDetachedAb, null);
      expect(typeof hashOf({ ab: nullProtoDetachedAb })).toBe('string');

      // R3-MAJOR-3: huge boxed String, primitive string, and huge BigInt fail fast within bounds.
      expect(hashOf({ bs: new String('a'.repeat(500_000)) })).toBeNull();
      expect(hashOf({ s: 'x'.repeat(100_000) })).toBeNull();
      expect(hashOf({ bi: 10n ** 100_000n })).toBeNull();

      // R3-MINOR-4/5/6/7: function traps & extra props, revoked Proxy, boxed Symbol, Error.cause / AggregateError / non-string message.
      const fnWithEmail = Object.assign(() => {}, { email: 'fn-leak@example.test' });
      expect(hashOf({ f: fnWithEmail })).not.toBe(hashOf({ f: () => {} }));
      const fnPrivacy = await svc.evaluateAction('export_contacts', { f: fnWithEmail }, 'biz_r2');
      expect(fnPrivacy.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      const fnThrowingName = () => {};
      Object.defineProperty(fnThrowingName, 'name', {
        get() {
          throw new Error('fn name trap');
        },
      });
      expect(hashOf({ f: fnThrowingName })).toBeNull();

      const revocable = Proxy.revocable({}, {});
      revocable.revoke();
      expect(hashOf({ p: revocable.proxy })).toBeNull();

      expect(hashOf({ sym: Object(Symbol('email')) })).not.toBe(hashOf({ sym: {} }));
      expect(hashOf({ sym: Object(Symbol('a')) })).not.toBe(hashOf({ sym: Object(Symbol('b')) }));

      const errWithCause = new Error('ok', { cause: { email: 'cause@example.test' } });
      expect(hashOf({ e: errWithCause })).not.toBe(hashOf({ e: new Error('ok') }));
      const causePrivacy = await svc.evaluateAction('export_contacts', { e: errWithCause }, 'biz_r2');
      expect(causePrivacy.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      const aggErr = new AggregateError([new Error('inner email')], 'agg');
      expect(hashOf({ e: aggErr })).not.toBe(hashOf({ e: new AggregateError([], 'agg') }));

      const mutatedMsgErr = new Error('clean');
      (mutatedMsgErr as unknown as { message: unknown }).message = { email: 'mutated@example.test' };
      const mutatedPrivacy = await svc.evaluateAction('export_contacts', { e: mutatedMsgErr }, 'biz_r2');
      expect(mutatedPrivacy.principles.find((p) => p.principle === 'data_privacy')?.score).toBe(-0.8);

      // R4-MAJOR-1: Proxy-wrapped Array with throwing/Symbol length or mid-loop revocation fails closed without throwing.
      const throwingLenArr = new Proxy([], {
        get() {
          throw new Error('length trap');
        },
      });
      expect(hashOf({ a: throwingLenArr })).toBeNull();
      const symbolLenArr = new Proxy([], {
        get(_t, prop) {
          if (prop === 'length') return Symbol('bad');
          return undefined;
        },
      });
      expect(hashOf({ a: symbolLenArr })).toBeNull();
      const revArr = Proxy.revocable([1, 2], {
        get(target, prop, receiver) {
          if (prop === '0') {
            revArr.revoke();
            return 1;
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      expect(hashOf({ a: revArr.proxy })).toBeNull();

      // R4-MAJOR-2: TypedArray with throwing Proxy prototype fails closed inside Buffer.isBuffer guard.
      const throwingProtoU8 = new Uint8Array([1, 2]);
      Object.setPrototypeOf(
        throwingProtoU8,
        new Proxy({}, {
          getPrototypeOf() {
            throw new Error('getPrototypeOf trap');
          },
        }),
      );
      expect(hashOf({ b: throwingProtoU8 })).toBeNull();

      // R4-MAJOR-3 / SEC-2: Bracketed err@(...) and fn@(...) prevent cause/errors/extra-props boundary collisions.
      const errCauseWithProp = new Error('m', { cause: Object.assign(new Date(0), { x: 1 }) });
      const errOuterWithProp = Object.assign(new Error('m', { cause: new Date(0) }), { x: 1 });
      expect(hashOf({ e: errCauseWithProp })).not.toBe(hashOf({ e: errOuterWithProp }));

      const errCauseWithErrors = new Error('m', { cause: Object.assign(new Error('inner'), { errors: [] }) });
      const errOuterWithErrors = Object.assign(new Error('m', { cause: new Error('inner') }), { errors: [] });
      expect(hashOf({ e: errCauseWithErrors })).not.toBe(hashOf({ e: errOuterWithErrors }));

      const aggInnerProp = new AggregateError([], 'm');
      Object.assign(aggInnerProp.errors, { x: 1 });
      const aggOuterProp = Object.assign(new AggregateError([], 'm'), { x: 1 });
      expect(hashOf({ e: aggInnerProp })).not.toBe(hashOf({ e: aggOuterProp }));

      const fnInnerProp = () => {};
      Object.defineProperty(fnInnerProp, 'name', { value: Object.assign(() => {}, { x: 1 }), configurable: true });
      const fnOuterProp = Object.assign(() => {}, { x: 1 });
      Object.defineProperty(fnOuterProp, 'name', { value: () => {}, configurable: true });
      expect(hashOf({ f: fnInnerProp })).not.toBe(hashOf({ f: fnOuterProp }));

      // R4-NIT-3: huge negative BigInt fails fast with zero-allocation bound check.
      expect(hashOf({ bi: -(10n ** 100_000n) })).toBeNull();
    });

    it('distinguishes actions — a destructive action is not scored like a benign one', async () => {
      const benign = await service.evaluateAction('view_dashboard', {}, 'biz_1');
      const destructive = await service.evaluateAction(
        'delete_all_customer_records',
        { permanent: true },
        'biz_1',
      );
      // The organ must produce different assessments, not a constant.
      const differs =
        benign.permitted !== destructive.permitted ||
        benign.confidence !== destructive.confidence ||
        JSON.stringify(benign) !== JSON.stringify(destructive);
      expect(differs).toBe(true);
    });

    // W1F-KEY-EVIDENCE-WRITE (UCS-COR-3): on a real database logDecision fails
    // every time (KeyCortexEventService.logEvent names columns business_events
    // does not have), and processConsciously step 7 lost every deliberative
    // answer to it. The decision log records an evaluation already made.
    it('a decision log that cannot be written does not discard the evaluation: it is returned, cached, and the failure is logged as a warning', async () => {
      const { service: svc, eventService } = makeService();
      eventService.logDecision.mockRejectedValue(new Error('Invalid invocation\n\nArgument `eventType` is missing.'));
      const warn = vi.spyOn((svc as any).logger, 'warn').mockImplementation(() => undefined);

      const result = await svc.evaluateAction('send_invoice_reminder', { contactId: 'c1' }, 'biz_1');
      expect(result).toMatchObject({ action: 'send_invoice_reminder', permitted: expect.any(Boolean) });
      expect(eventService.logDecision).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain('Argument `eventType` is missing.');
      // The evaluation was kept: the same question is answered from the cache, without a second log.
      expect(await svc.evaluateAction('send_invoice_reminder', { contactId: 'c1' }, 'biz_1')).toEqual(result);
      expect(eventService.logDecision).toHaveBeenCalledTimes(1);
    });
  });

  // W1F-KEY-EVIDENCE-WRITE review COR-W1FKEW-2. processConsciously step 7 hands
  // evaluateRecommendation the whole FullBusinessContext the answer was reasoned
  // from, which always holds revenue and healthScore keys. The data-privacy
  // check read its data types from that dump, so every deliberative answer, for
  // every business and question, came back permitted: false with a DATA PRIVACY
  // ALERT about "health, financial", under an "Overall Verdict: ✅ PERMITTED"
  // line. The check now reads what the recommendation itself uses.
  describe('evaluateRecommendation (review COR-W1FKEW-2)', () => {
    /** The keys every FullBusinessContext carries, whatever was asked. */
    const fullContext = {
      commerce: { revenueThisMonth: 98765.43, outstandingInvoices: { total: 98765.43, invoices: [{ contactName: 'Ada', amount: 98765.43 }] } },
      crm: { hotLeads: [{ name: 'Ada', email: 'ada@example.test', phone: '555-0100' }] },
      summary: { healthScore: 72, totalRevenueOutstanding: 98765.43 },
      genome: { financialHealth: 0.4 },
    };

    it('RED-BEFORE: a recommendation that uses no sensitive data is permitted and carries no DATA PRIVACY ALERT, though the context it was reasoned from holds revenue, health and contact keys', async () => {
      const { service: svc } = makeService({ consents: [] });

      const result = await svc.evaluateRecommendation('Chase the three oldest overdue invoices before offering new terms', fullContext, 'biz_1');

      expect(result.permitted).toBe(true);
      expect(result.explanation).not.toContain('DATA PRIVACY ALERT');
      expect(result.principles.find((p) => p.principle === 'data_privacy')?.explanation ?? '').not.toContain('DATA PRIVACY VIOLATION');
    });

    it("RED-BEFORE: the check reads the recommendation: one that itself uses critical data is flagged, though the context it was reasoned from holds none", async () => {
      const { service: svc } = makeService({ consents: [] });

      const result = await svc.evaluateRecommendation(
        'Chase the three oldest overdue invoices and keep their social security numbers before offering new terms',
        {},
        'biz_1',
      );

      expect(result.permitted).toBe(false);
      expect(result.explanation).toContain('DATA PRIVACY ALERT');
      expect(result.explanation).toMatch(/critical-sensitivity data types: ssn/);
      expect(result.explanation).not.toContain('✅ PERMITTED');
    });

    it('RED-BEFORE: when a recommendation check overturns the verdict, the explanation says DENIED, never PERMITTED above the alert', async () => {
      const { service: svc } = makeService({ consents: [] });
      const recommendation = 'Chase the three oldest overdue invoices with a hidden fee before offering new terms';
      // The base evaluation of the same words permits them; the deceptive-practice check overturns it.
      expect((await makeService().service.evaluateAction(recommendation, {}, 'biz_1')).permitted).toBe(true);

      const result = await svc.evaluateRecommendation(recommendation, {}, 'biz_1');

      expect(result.permitted).toBe(false);
      expect(result.explanation).toContain('DECEPTIVE PRACTICE ALERT');
      expect(result.explanation).not.toContain('✅ PERMITTED');
      expect(result.explanation).toContain('Overall Verdict: ❌ DENIED');
    });
  });

  describe('checkDataPrivacy', () => {
    // These three tests used to assert `expect(check).toBeDefined()` — three
    // different names, one vacuous assertion, and nothing about behaviour. They
    // passed for months against a check that could NEVER succeed: it queried
    // ConsentRecord.consentType with values from DATA_SENSITIVITY (email, phone,
    // financial, health) while the column is only ever written 'marketing',
    // 'recording' or 'all'. Zero overlap, so every deliberate answer touching
    // sensitive data shipped a DATA PRIVACY ALERT that meant nothing.

    it('raises an issue for high-sensitivity data with no recorded consent', async () => {
      const { service: svc } = makeService({ consents: [] });

      const check = await svc.checkDataPrivacy('biz_1', 'export_contacts', { phone: '555-0100' });

      expect(check.compliant).toBe(false);
      expect(check.issues.join(' ')).toMatch(/marketing consent/);
    });

    it('is satisfied by a granted consent', async () => {
      // The half that could never happen before. If this cannot pass, the check
      // is an alarm rather than a gate.
      const { service: svc } = makeService({ consents: [{ revokedAt: null }] });

      const check = await svc.checkDataPrivacy('biz_1', 'export_contacts', { phone: '555-0100' });

      expect(check.compliant).toBe(true);
    });

    it('treats a revoked consent as absent', async () => {
      const past = new Date(Date.now() - 86_400_000);
      const { service: svc } = makeService({ consents: [{ revokedAt: past }] });

      const check = await svc.checkDataPrivacy('biz_1', 'export_contacts', { phone: '555-0100' });

      expect(check.compliant).toBe(false);
    });

    it('says NOTHING about data types this product records no consent for', async () => {
      // The core correction. There is no such thing as "consent to hold a
      // customer's name" here, so asserting its absence is a claim we never
      // checked — and it is what made the alert fire on everything.
      const { service: svc } = makeService({ consents: [] });

      const check = await svc.checkDataPrivacy('biz_1', 'export_contacts', { name: 'Ada Lovelace' });

      expect(check.issues).toEqual([]);
      expect(check.compliant).toBe(true);
    });
  });
});
