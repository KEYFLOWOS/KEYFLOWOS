import { defineConfig } from "vitest/config";
import { BaseSequencer } from "vitest/node";
import react from "@vitejs/plugin-react";
import path from "path";
import { createGrahamLptSequencer } from "../../scripts/ci/graham-lpt-sequencer.mjs";

const GrahamLptSequencer = createGrahamLptSequencer(BaseSequencer);

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    exclude: ["node_modules", ".next", "e2e/**/*", "**/*.e2e.spec.ts"],
    sequence: {
      sequencer: GrahamLptSequencer,
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
