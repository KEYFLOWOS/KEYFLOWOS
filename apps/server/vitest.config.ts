import { defineConfig } from 'vitest/config';
import { serverTransform } from './vitest.transform.config';

export default defineConfig({
  // Emits decorator metadata as tsc does, so the ValidationPipe validates. See vitest.transform.config.ts.
  plugins: [serverTransform()],
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./test/no-keepalive.setup.js'],
    // Vitest 3 enforces testTimeout after synchronous test bodies return; full-repo
    // AST census specs and large property matrices (e.g. job-role-policy K2 in
    // proof-manifest runs) legitimately exceed Vitest's 5s default under CI contention.
    testTimeout: 120_000,
  },
});
