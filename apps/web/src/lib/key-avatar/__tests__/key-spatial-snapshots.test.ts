import { describe, expect, it } from "vitest";
import { DEFAULT_KEY_AVATAR_CONFIG } from "../key-avatar-config";
import {
  applySpatialIteration,
  deleteSpatialIteration,
  listSpatialIterations,
  saveSpatialIteration,
} from "../key-spatial-snapshots";

describe("KeySpatialIterationSlot Multi-Slot Library", () => {
  it("saves, lists, applies, and deletes named 3D design iterations cleanly", () => {
    window.localStorage.clear();
    const customConfig = {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "lotus-v2",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, radius: 2.25 },
    };

    const created = saveSpatialIteration("Electric Lotus v2", customConfig);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const slots = listSpatialIterations();
    expect(slots).toHaveLength(1);
    expect(slots[0].name).toBe("Electric Lotus v2");
    expect(slots[0].config.dome.radius).toBe(2.25);

    const applied = applySpatialIteration(created.slot.id);
    expect(applied.ok).toBe(true);

    const removed = deleteSpatialIteration(created.slot.id);
    expect(removed.ok).toBe(true);
    expect(listSpatialIterations()).toHaveLength(0);
  });
});
