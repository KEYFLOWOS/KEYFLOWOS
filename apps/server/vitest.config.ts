import { defineConfig } from 'vitest/config';
import { serverTransform } from './vitest.transform.config';

export default defineConfig({
  // Emits decorator metadata as tsc does, so the ValidationPipe validates. See vitest.transform.config.ts.
  plugins: [serverTransform()],
  test: {
    globals: true,
    environment: 'node',
    // FU-UNIT-GUARD-CI (D-221): install the unit network guard in test:ci and the
    // proof runners as well as vitest.unit.config.ts, keeping no-keepalive.setup.js
    // registered explicitly for P289 / main-red-alert.spec.mjs.
    setupFiles: ['./test/no-keepalive.setup.js', './test/unit.setup.js'],
    // Vitest 3 enforces testTimeout after synchronous test bodies return; full-repo
    // AST census specs and large property matrices (e.g. job-role-policy K2 in
    // proof-manifest runs) legitimately exceed Vitest's 5s default under CI contention.
    testTimeout: 120_000,
    // Signals to specs (e.g. unit-network-guard.spec.ts) that the default CI
    // config has already installed the network guard before module load.
    env: { VITEST_KEYFLOW_NETWORK_GUARD: '1' },
  },
});
