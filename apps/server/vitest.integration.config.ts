import { defineConfig } from 'vitest/config';
import { BaseSequencer } from 'vitest/node';
import { serverTransform } from './vitest.transform.config';
import { createLptVitestSequencer } from '../../scripts/ci/plan-vitest-shards.mjs';

// Shard 1 also executes test:e2e (~90s) and Shard 2 executes test:smoke (~15s).
// Biasing Graham's LPT planner balances all 4 server shards to finish together.
const LptServerIntegrationSequencer = createLptVitestSequencer(BaseSequencer, {
  shardBiasMs: [90_000, 15_000, 0, 0],
});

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
