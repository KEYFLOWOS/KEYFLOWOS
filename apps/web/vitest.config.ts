import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import react from "@vitejs/plugin-react";
import path from "path";
import { loadTimingsMap, normalizePosixRel, selectLptShard } from "../../scripts/ci/plan-vitest-shards.mjs";

class LptWebSequencer extends BaseSequencer {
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
    });
  }
}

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
