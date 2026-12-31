import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const shared = require('../../../dist/src/index.js');

describe('@keyflow/shared deterministic engines — real execution & negative controls', () => {
  it('StateMachine enforces valid transitions, terminal lock, and INV-SM-03 dual-control self-approval ban', () => {
    // Exercise canonical APPROVAL_STATE_MACHINE (INV-SM-03)
    const selfAttempt = shared.APPROVAL_STATE_MACHINE.transition('PENDING', 'APPROVE', {
      requesterId: 'user_a',
      actorId: 'user_a',
      actorAuthorized: true,
      expired: false,
    });
    assert.equal(selfAttempt.allowed, false);
    assert.equal(selfAttempt.code, 'GUARD_FAILED');

    const approved = shared.APPROVAL_STATE_MACHINE.transition('PENDING', 'APPROVE', {
      requesterId: 'user_a',
      actorId: 'user_b',
      actorAuthorized: true,
      expired: false,
    });
    assert.equal(approved.allowed, true);
    assert.equal(approved.to, 'APPROVED');

    // Terminal state lock: createStateMachine refuses outgoing transitions from terminal state
    assert.throws(() => {
      shared.createStateMachine({
        name: 'broken-terminal',
        initial: 'OPEN',
        states: ['OPEN', 'CLOSED'],
        terminalStates: ['CLOSED'],
        transitions: [{ from: 'CLOSED', event: 'REOPEN', to: 'OPEN' }],
      });
    }, /terminal state/i);
  });

  it('CircuitBreaker trips after failure threshold, rejects during cooldown, and recovers after half-open probe', async () => {
    let nowMs = 1_000;
    const breaker = new shared.CircuitBreaker({
      name: 'provider-test',
      failureThreshold: 2,
      cooldownMs: 5_000,
      clock: () => nowMs,
    });

    await assert.rejects(() => breaker.execute(async () => { throw new Error('err-1'); }));
    assert.equal(breaker.snapshot().state, 'CLOSED');

    nowMs = 2_000;
    await assert.rejects(() => breaker.execute(async () => { throw new Error('err-2'); }));
    assert.equal(breaker.snapshot().state, 'OPEN');

    // Cooldown rejection (fast fail)
    nowMs = 3_000;
    await assert.rejects(
      () => breaker.execute(async () => 'should-not-run'),
      (err) => err instanceof shared.CircuitOpenError && err.code === 'CIRCUIT_OPEN',
    );

    // After cooldown expires, half-open probe succeeds and closes circuit
    nowMs = 8_000;
    const value = await breaker.execute(async () => 'recovered-ok');
    assert.equal(value, 'recovered-ok');
    assert.equal(breaker.snapshot().state, 'CLOSED');
  });

  it('PolicyEngine fails closed by default and enforces higher-priority deny over allow', () => {
    const pack = {
      id: 'tenant-ops',
      version: '1.0.0',
      defaultDecision: 'deny',
      defaultReason: 'Default deny',
      rules: [
        {
          id: 'deny-suspended',
          description: 'Suspended accounts are denied',
          priority: 100,
          when: [{ field: 'suspended', op: 'eq', value: true }],
          decision: 'deny',
          reason: 'Account suspended',
        },
        {
          id: 'allow-read',
          description: 'Staff and owners may read',
          priority: 50,
          when: [
            { field: 'action', op: 'eq', value: 'read' },
            { field: 'role', op: 'in', value: ['STAFF', 'OWNER'] },
          ],
          decision: 'allow',
          reason: 'Authorized reader',
        },
      ],
    };

    const allowed = shared.evaluatePolicy(pack, { action: 'read', role: 'STAFF', suspended: false });
    assert.equal(allowed.decision, 'allow');
    assert.equal(allowed.matchedRuleId, 'allow-read');

    // Negative control 1: unlisted action fails closed
    const unlisted = shared.evaluatePolicy(pack, { action: 'delete', role: 'STAFF', suspended: false });
    assert.equal(unlisted.decision, 'deny');
    assert.equal(unlisted.matchedRuleId, null);

    // Negative control 2: higher-priority explicit deny overrides allow
    const suspended = shared.evaluatePolicy(pack, { action: 'read', role: 'OWNER', suspended: true });
    assert.equal(suspended.decision, 'deny');
    assert.equal(suspended.matchedRuleId, 'deny-suspended');
  });

  it('parseMoneyToCents handles DR/CR indicators, parenthetical negatives, and rejects formula injection', () => {
    assert.equal(shared.parseMoneyToCents('-100.00 DR'), -10000);
    assert.equal(shared.parseMoneyToCents('(100.00) DR'), -10000);
    assert.equal(shared.parseMoneyToCents('100.00 DR'), -10000);
    assert.equal(shared.parseMoneyToCents('100.00 CR'), 10000);
    assert.equal(shared.parseMoneyToCents('$1,234.56'), 123456);
    assert.equal(shared.parseMoneyToCents('=CMD()'), null);
  });

  it('parseMoneyToMinorUnits & formatMinorUnits enforce ISO 4217 0/2/3-decimal exponents', () => {
    assert.equal(shared.getCurrencyExponent('JPY'), 0);
    assert.equal(shared.getCurrencyExponent('TTD'), 2);
    assert.equal(shared.getCurrencyExponent('USD'), 2);
    assert.equal(shared.getCurrencyExponent('KWD'), 3);
    assert.equal(shared.parseMoneyToMinorUnits('¥1,500', { currency: 'JPY' }), 1500);
    assert.equal(shared.formatMinorUnits(1500, 'JPY'), '1500');
    assert.equal(shared.parseMoneyToMinorUnits('KWD 12.345', { currency: 'KWD' }), 12345);
    assert.equal(shared.formatMinorUnits(-12345, 'KWD'), '-12.345');
    assert.equal(shared.parseMoneyToMinorUnits('TT$250.50', { currency: 'TTD' }), 25050);
    assert.equal(shared.formatMinorUnits(25050, 'TTD'), '250.50');
  });

  it('deterministicSha256Hex & canonicalJsonFingerprint match NIST FIPS 180-4 vectors and RFC 8785 JCS rules', () => {
    // Official NIST FIPS 180-4 test vectors
    assert.equal(
      shared.deterministicSha256Hex(''),
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    assert.equal(
      shared.deterministicSha256Hex('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    // RFC 8785 JCS: key order invariance, undefined prop omission, -0 normalized to 0
    const h1 = shared.canonicalJsonFingerprint({ b: 1, a: -0, ignored: undefined });
    const h2 = shared.canonicalJsonFingerprint({ a: 0, b: 1 });
    assert.equal(h1, h2);
    assert.match(h1, /^[0-9a-f]{64}$/);
  });

  it('checkProperty shrinks failing counterexamples to minimal reproducible witnesses (QuickCheck/Hypothesis)', () => {
    let caught = null;
    try {
      shared.checkProperty(
        (rng) => Array.from({ length: rng.int(5, 15) }, () => rng.int(50, 500)),
        (arr) => !arr.some((x) => x > 100),
        { trials: 50, seed: 202612, name: 'array-threshold-shrink' },
      );
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof shared.PropertyFalsifiedError);
    assert.ok(caught.shrinkSteps > 0, 'Expected shrinker to take > 0 minimization steps');
    assert.deepEqual(caught.shrunkCounterexample, [101]);
    assert.ok(caught.rawCounterexample.length >= 5);
  });

  it('validateForgeBlueprint rejects float money, open default-allow policy, and unapproved deps', () => {
    const templates = shared.listStarterForgeTemplates();
    assert.ok(templates.length >= 2);
    assert.equal(shared.validateForgeBlueprint(templates[0]).valid, true);

    const invalid = {
      ...templates[0],
      fields: [{ name: 'amount', type: 'float', required: true }],
      policy: { id: 'bad', defaultDecision: 'allow' },
      externalDependencies: ['evil-pkg'],
    };
    const res = shared.validateForgeBlueprint(invalid);
    assert.equal(res.valid, false);
    const rules = new Set(res.violations.map((v) => v.rule));
    assert.ok(rules.has('EG-018'));
    assert.ok(rules.has('E03-FAIL-CLOSED'));
    assert.ok(rules.has('D-403'));
  });
});
