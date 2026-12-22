import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { serverTransform } from './vitest.transform.config';
import { loadTimingsMap, normalizePosixRel, selectLptShard } from '../../scripts/ci/plan-vitest-shards.mjs';

// Shard 1 also executes test:e2e (~90s) and Shard 2 executes test:smoke (~15s).
// Biasing Graham's LPT planner balances all 4 server shards to finish together.
class LptServerIntegrationSequencer extends BaseSequencer {
  async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shardCfg = this.ctx.config.shard;
    if (!shardCfg || !Number.isInteger(shardCfg.count) || shardCfg.count <= 1) {
      return files;
    }
    const { defaultMs, files: timings } = loadTimingsMap();
    const items = files.map((spec) => ({
      key: normalizePosixRel(spec.moduleId),
      value: spec,
    }));
    return selectLptShard(items, {
      shardIndex: shardCfg.index,
      shardCount: shardCfg.count,
      timings,
      defaultMs,
      shardBiasMs: [90_000, 15_000, 0, 0],
    });
  }
}

export default defineConfig({
  // Emits decorator metadata as tsc does, so the ValidationPipe validates. See vitest.transform.config.ts.
  plugins: [serverTransform()],
  test: {
    include: ['test/**/*.integration.test.ts', 'src/**/*.integration.test.ts'],
    globals: true,
    environment: 'node',
    setupFiles: ['./test/no-keepalive.setup.js'],
    sequence: {
      sequencer: LptServerIntegrationSequencer,
    },
  },
});
