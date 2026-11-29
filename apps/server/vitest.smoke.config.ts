import { defineConfig } from 'vitest/config';
import { serverTransform } from './vitest.transform.config';

export default defineConfig({
  // Emits decorator metadata as tsc does, so the ValidationPipe validates. See vitest.transform.config.ts.
  plugins: [serverTransform()],
  test: {
    include: ['test/**/*.smoke.test.ts'],
    setupFiles: ['./test/no-keepalive.setup.js'],
    globals: true,
    environment: 'node',
  },
});
