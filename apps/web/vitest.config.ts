import { defineConfig } from "vitest/config";
import { BaseSequencer } from "vitest/node";
import react from "@vitejs/plugin-react";
import path from "path";
import { createLptVitestSequencer } from "../../scripts/ci/plan-vitest-shards.mjs";

const LptWebSequencer = createLptVitestSequencer(BaseSequencer);

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    exclude: ["node_modules", ".next", "e2e/**/*", "**/*.e2e.spec.ts"],
    sequence: {
      sequencer: LptWebSequencer,
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
