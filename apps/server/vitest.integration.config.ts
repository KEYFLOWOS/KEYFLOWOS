import { defineConfig } from 'vitest/config';
import { BaseSequencer } from 'vitest/node';
import { createGrahamLptSequencer } from '../../scripts/ci/graham-lpt-sequencer.mjs';
import { serverTransform } from './vitest.transform.config';

const GrahamLptSequencer = createGrahamLptSequencer(BaseSequencer);

export default defineConfig({
  // Emits decorator metadata as tsc does, so the ValidationPipe validates. See vitest.transform.config.ts.
  plugins: [serverTransform()],
  test: {
    include: ['test/**/*.integration.test.ts', 'src/**/*.integration.test.ts'],
    globals: true,
    environment: 'node',
    setupFiles: ['./test/no-keepalive.setup.js'],
    sequence: {
      sequencer: GrahamLptSequencer,
    },
  },
});
