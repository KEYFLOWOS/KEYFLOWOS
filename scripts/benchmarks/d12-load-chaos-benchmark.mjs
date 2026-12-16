#!/usr/bin/env node
/**
 * D12 Multi-Tenant Load, Tail-Latency & Chaos Benchmark Harness.
 *
 * Exercises compiled `@keyflow/shared` deterministic kernels directly (zero fake mocks,
 * zero external network traffic) across 50 simulated concurrent tenants and emits a
 * reproducible JSON benchmark receipt.
 *
 * Usage:
 *   node scripts/benchmarks/d12-load-chaos-benchmark.mjs [--out path/to/receipt.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const shared = require(path.resolve(process.cwd(), 'packages/shared/dist/src/index.js'));

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(4));
}

function summarizeLatenciesMs(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    minMs: Number((sorted[0] ?? 0).toFixed(4)),
    meanMs: Number((sorted.length ? sum / sorted.length : 0).toFixed(4)),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(4)),
  };
}

function runFairnessNoisyNeighborBenchmark() {
  let fakeNow = 1_700_000_000_000;
  const limiter = new shared.TokenBucketFairnessLimiter({
    clock: () => fakeNow,
    capacity: 60,
    refillPerSecond: 10,
  });

  const noisyTenant = 'tenant_noisy_00';
  const normalTenants = Array.from({ length: 49 }, (_, i) => `tenant_norm_${String(i + 1).padStart(2, '0')}`);

  let noisyAllowed = 0;
  let noisyThrottled = 0;
  let normalAllowed = 0;
  let normalThrottled = 0;
  const latencies = [];

  const wallStart = performance.now();
  // Fire 2,000 burst attempts from noisy tenant interleaved with 49 normal tenants (50 req each)
  for (let round = 0; round < 50; round++) {
    for (let burst = 0; burst < 40; burst++) {
      const t0 = performance.now();
      const res = limiter.consume(noisyTenant, 1);
      latencies.push(performance.now() - t0);
      if (res.allowed) noisyAllowed += 1;
      else noisyThrottled += 1;
    }
    for (const tenant of normalTenants) {
      const t0 = performance.now();
      const res = limiter.consume(tenant, 1);
      latencies.push(performance.now() - t0);
      if (res.allowed) normalAllowed += 1;
      else normalThrottled += 1;
    }
  }
  const wallMs = performance.now() - wallStart;
  const totalOps = noisyAllowed + noisyThrottled + normalAllowed + normalThrottled;

  return {
    name: 'D12-B1: 50-Tenant Fairness & Noisy-Neighbor Isolation',
    passed: normalThrottled === 0 && noisyAllowed === 60 && noisyThrottled === 1940,
    totalOps,
    opsPerSec: Math.round((totalOps / wallMs) * 1000),
    noisyTenant: { allowed: noisyAllowed, throttled: noisyThrottled },
    normalTenants: { count: normalTenants.length, allowed: normalAllowed, throttled: normalThrottled },
    latency: summarizeLatenciesMs(latencies),
  };
}

async function runCircuitBreakerChaosBenchmark() {
  let fakeNow = 1_700_000_000_000;
  const registry = new shared.CircuitBreakerRegistry({
    clock: () => fakeNow,
    failureThreshold: 5,
    cooldownMs: 30_000,
    halfOpenSuccessThreshold: 2,
  });

  const breaker = registry.getOrCreate('stripe-provider');

  // Phase 1: Inject 5 consecutive downstream 503 crashes
  for (let i = 0; i < 5; i++) {
    await breaker
      .execute(async () => {
        throw new Error(`HTTP 503 injected fault #${i + 1}`);
      })
      .catch(() => undefined);
  }
  const trippedState = registry.snapshots().find((b) => b.name === 'stripe-provider')?.state;

  // Phase 2: Measure 1,000 fast-fail load-shedding rejections while OPEN
  const openFastFailLatencies = [];
  let shedCount = 0;
  for (let i = 0; i < 1000; i++) {
    const t0 = performance.now();
    try {
      await breaker.execute(async () => 'should-not-run');
    } catch {
      shedCount += 1;
    }
    openFastFailLatencies.push(performance.now() - t0);
  }

  // Phase 3: Advance past cooldown and verify HALF_OPEN -> CLOSED recovery
  fakeNow += 31_000;
  await breaker.execute(async () => 'probe-1-ok');
  const midRecoveryState = registry.snapshots().find((b) => b.name === 'stripe-provider')?.state;
  await breaker.execute(async () => 'probe-2-ok');
  const recoveredState = registry.snapshots().find((b) => b.name === 'stripe-provider')?.state;

  const openStats = summarizeLatenciesMs(openFastFailLatencies);
  return {
    name: 'D12-B2: Circuit-Breaker Chaos Trip, Fast-Fail Shedding & Recovery',
    passed:
      trippedState === 'OPEN' &&
      shedCount === 1000 &&
      midRecoveryState === 'HALF_OPEN' &&
      recoveredState === 'CLOSED' &&
      openStats.p99Ms < 2.0,
    trippedState,
    shedCount,
    midRecoveryState,
    recoveredState,
    openFastFailLatency: openStats,
  };
}

async function runOutboxAndIdempotencyChaosBenchmark() {
  const store = new shared.InMemorySagaOutboxStore();
  let fakeNow = 1_700_000_000_000;
  const outbox = new shared.TransactionalOutboxCoordinator(store, {
    clock: () => fakeNow,
    baseRetryDelayMs: 100,
    maxRetryDelayMs: 5_000,
  });

  const messageCount = 500;
  const latencies = [];
  const wallStart = performance.now();
  for (let i = 0; i < messageCount; i++) {
    const t0 = performance.now();
    await outbox.enqueueEvent({
      id: `chaos_msg_${i}`,
      businessId: `tenant_${i % 50}`,
      aggregateType: 'webhook_delivery',
      aggregateId: `wh_${i % 20}`,
      eventType: 'invoice.paid',
      payload: { seq: i },
      maxAttempts: 3,
    });
    latencies.push(performance.now() - t0);
  }

  // Simulate transient 20% crash rate on first relay pass, then 100% healthy after recovery
  let firstPassFailures = 0;
  const pass1 = await outbox.relayBatch(async (env) => {
    const seq = env.payload.seq;
    if (seq % 5 === 0) {
      firstPassFailures += 1;
      throw new Error('Injected transient worker crash');
    }
  }, messageCount);

  fakeNow += 10_000;
  const pass2 = await outbox.relayBatch(async () => undefined, messageCount);
  const wallMs = performance.now() - wallStart;

  return {
    name: 'D12-B3: 500-Message Transactional Outbox Crash & Recovery Stress',
    passed:
      pass1.delivered === 400 &&
      pass1.retried === 100 &&
      pass1.deadLettered === 0 &&
      pass2.delivered === 100 &&
      pass2.retried === 0 &&
      pass2.deadLettered === 0,
    messageCount,
    firstPassFailures,
    pass1,
    pass2,
    totalWallMs: Number(wallMs.toFixed(2)),
    enqueueLatency: summarizeLatenciesMs(latencies),
  };
}

async function main() {
  const outFlagIdx = process.argv.indexOf('--out');
  const outPath = outFlagIdx >= 0 ? process.argv[outFlagIdx + 1] : null;

  const results = [
    runFairnessNoisyNeighborBenchmark(),
    await runCircuitBreakerChaosBenchmark(),
    await runOutboxAndIdempotencyChaosBenchmark(),
  ];

  const report = {
    schemaVersion: '1.0.0',
    benchmarkSuite: 'KEYFLOWOS-D12-LOAD-CHAOS',
    executedAt: new Date().toISOString(),
    nodeVersion: process.version,
    allPassed: results.every((r) => r.passed),
    benchmarks: results,
  };

  const json = JSON.stringify(report, null, 2);
  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(path.resolve(outPath), `${json}\n`, 'utf8');
  }
  console.log(json);
  if (!report.allPassed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
