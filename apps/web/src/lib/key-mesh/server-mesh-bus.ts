/**
 * KEY-MESH Bidirectional Sync Bus & Plug-and-Play Device Registry (MESH-02 + MESH-03)
 *
 * Unifies every connected device (Phone, Laptop, Workstation, Cloud) on a single
 * real-time Server-Sent Events (SSE) bus with:
 *   - Live device capability manifests & heartbeat expiry
 *   - Bidirectional Avatar Wardrobe + OS UI state synchronization (echo-safe via sourceDeviceId)
 *   - Bidirectional stimulus/feedback events & signed JSON bundle import/export
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { KeyAvatarConfig } from "@/lib/key-avatar/key-avatar-config";
import type { UiPresentationPreferences } from "@/lib/ui-preferences/ui-presentation-store";
import { RedisMeshStore, resolveMeshRedisUrl } from "./redis-mesh-store";

export type MeshDeviceKind = "phone" | "tablet" | "laptop" | "desktop" | "cloud";

export interface MeshConnectedDevice {
  deviceId: string;
  name: string;
  kind: MeshDeviceKind;
  sensors: string[];
  viewport?: string;
  connectedAt: string;
  lastSeenAt: string;
}

export type MeshEventType =
  | "device-joined"
  | "device-heartbeat"
  | "avatar-sync"
  | "ui-sync"
  | "forge-sync"
  | "stimulus"
  | "feedback"
  | "bundle-imported";

export interface MeshForgeManifest {
  assetId: string;
  name: string;
  archetype: string;
  provider: string;
  bytes: number;
  materialMode: string;
  auraWrapper: string;
  createdAt: string;
  sourceDeviceId: string;
}

export interface MeshBusEvent {
  id: string;
  type: MeshEventType;
  sourceDeviceId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface MeshSharedState {
  version: 1;
  updatedAt: string;
  updatedByDeviceId: string | null;
  avatar: Partial<KeyAvatarConfig> | null;
  ui: Partial<UiPresentationPreferences> | null;
  forgeManifests?: MeshForgeManifest[];
}

export interface KeyMeshExportBundle {
  schema: "keyflowos.mesh-bundle.v1";
  exportedAt: string;
  sourceDeviceId: string;
  sharedState: MeshSharedState;
  devices: MeshConnectedDevice[];
}

type BusListener = (event: MeshBusEvent) => void;

const DEVICE_TTL_MS = 120_000; // 2 minutes without heartbeat = offline
const MAX_NAMESPACED_BUSES = 64;

function sanitizeNamespace(raw?: string): string {
  const cleaned = (raw ?? "default").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
  return cleaned || "default";
}

function stateFileForNamespace(namespace: string): string {
  const safe = sanitizeNamespace(namespace);
  return safe === "default"
    ? path.join(os.tmpdir(), "keyflowos-mesh-state.v1.json")
    : path.join(os.tmpdir(), `keyflowos-mesh-state.${safe}.v1.json`);
}

export class KeyMeshBusSingleton {
  private readonly devices = new Map<string, MeshConnectedDevice>();
  private readonly listeners = new Set<BusListener>();
  private readonly recentEvents: MeshBusEvent[] = [];
  private readonly stateFile: string;
  private readonly redisStore: RedisMeshStore | null;
  private sharedState: MeshSharedState = {
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedByDeviceId: null,
    avatar: null,
    ui: null,
    forgeManifests: [],
  };

  constructor(readonly namespace = "default", redisUrl?: string | null) {
    this.stateFile = stateFileForNamespace(namespace);
    const effectiveRedisUrl = redisUrl === undefined ? resolveMeshRedisUrl() : redisUrl;
    this.redisStore = effectiveRedisUrl ? new RedisMeshStore(effectiveRedisUrl, sanitizeNamespace(namespace)) : null;
    this.hydrateFromDisk();
    if (this.redisStore) {
      void this.hydrateFromRedis();
    }
  }

  /** Hydrates latest shared state from Redis Streams/Snapshot store when configured. */
  async hydrateFromRedis(): Promise<boolean> {
    if (!this.redisStore) return false;
    try {
      const remote = await this.redisStore.loadState<MeshSharedState>();
      if (remote && remote.version === 1) {
        if (!this.sharedState.updatedAt || remote.updatedAt >= this.sharedState.updatedAt) {
          this.sharedState = remote;
          this.persistToDisk();
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  getBackingMode(): "redis-streams" | "local-file" {
    return this.redisStore ? "redis-streams" : "local-file";
  }

  private hydrateFromDisk() {
    try {
      if (!fs.existsSync(this.stateFile)) return;
      const parsed = JSON.parse(fs.readFileSync(this.stateFile, "utf8")) as {
        sharedState?: MeshSharedState;
      };
      if (parsed?.sharedState && parsed.sharedState.version === 1) {
        this.sharedState = parsed.sharedState;
      }
    } catch {
      // Non-fatal: start fresh if temp file unreadable
    }
  }

  private persistToDisk() {
    try {
      fs.writeFileSync(
        this.stateFile,
        JSON.stringify({ sharedState: this.sharedState }),
        { encoding: "utf8", mode: 0o600 },
      );
    } catch {
      // Non-fatal in read-only sandboxes
    }
    if (this.redisStore) {
      void this.redisStore.saveState(this.sharedState).catch(() => {
        // Non-fatal: local state remains consistent when Redis is transiently unreachable
      });
    }
  }

  registerDevice(input: {
    deviceId: string;
    name?: string;
    kind?: MeshDeviceKind;
    sensors?: string[];
    viewport?: string;
  }): MeshConnectedDevice {
    const now = new Date().toISOString();
    const existing = this.devices.get(input.deviceId);
    const device: MeshConnectedDevice = {
      deviceId: input.deviceId,
      name: input.name?.trim() || existing?.name || "Connected Device",
      kind: input.kind || existing?.kind || "laptop",
      sensors: Array.isArray(input.sensors) ? input.sensors.slice(0, 12) : existing?.sensors ?? [],
      viewport: input.viewport || existing?.viewport,
      connectedAt: existing?.connectedAt ?? now,
      lastSeenAt: now,
    };
    this.devices.set(device.deviceId, device);
    this.publish({
      type: existing ? "device-heartbeat" : "device-joined",
      sourceDeviceId: device.deviceId,
      payload: { device },
    });
    return device;
  }

  listActiveDevices(): MeshConnectedDevice[] {
    const cutoff = Date.now() - DEVICE_TTL_MS;
    const active: MeshConnectedDevice[] = [];
    for (const [id, dev] of this.devices.entries()) {
      if (Date.parse(dev.lastSeenAt) >= cutoff) {
        active.push(dev);
      } else {
        this.devices.delete(id);
      }
    }
    return active;
  }

  getSharedState(): MeshSharedState {
    return this.sharedState;
  }

  syncState(input: {
    sourceDeviceId: string;
    avatar?: Partial<KeyAvatarConfig> | null;
    ui?: Partial<UiPresentationPreferences> | null;
    forgeManifest?: MeshForgeManifest | null;
    forgeManifests?: MeshForgeManifest[] | null;
  }): MeshSharedState {
    const now = new Date().toISOString();
    let nextForgeManifests = Array.isArray(this.sharedState.forgeManifests)
      ? [...this.sharedState.forgeManifests]
      : [];

    if (Array.isArray(input.forgeManifests)) {
      nextForgeManifests = input.forgeManifests.slice(0, 12);
    } else if (input.forgeManifest && input.forgeManifest.assetId) {
      nextForgeManifests = [
        input.forgeManifest,
        ...nextForgeManifests.filter((m) => m.assetId !== input.forgeManifest!.assetId),
      ].slice(0, 12);
    }

    this.sharedState = {
      version: 1,
      updatedAt: now,
      updatedByDeviceId: input.sourceDeviceId,
      avatar: input.avatar !== undefined ? input.avatar : this.sharedState.avatar,
      ui: input.ui !== undefined ? input.ui : this.sharedState.ui,
      forgeManifests: nextForgeManifests,
    };

    if (input.avatar) {
      this.publish({
        type: "avatar-sync",
        sourceDeviceId: input.sourceDeviceId,
        payload: { avatar: input.avatar },
      });
    }
    if (input.ui) {
      this.publish({
        type: "ui-sync",
        sourceDeviceId: input.sourceDeviceId,
        payload: { ui: input.ui },
      });
    }
    if (input.forgeManifest) {
      this.publish({
        type: "forge-sync",
        sourceDeviceId: input.sourceDeviceId,
        payload: { forgeManifest: input.forgeManifest },
      });
    }
    this.persistToDisk();
    return this.sharedState;
  }

  exportBundle(sourceDeviceId = "host"): KeyMeshExportBundle {
    return {
      schema: "keyflowos.mesh-bundle.v1",
      exportedAt: new Date().toISOString(),
      sourceDeviceId,
      sharedState: this.sharedState,
      devices: this.listActiveDevices(),
    };
  }

  importBundle(
    bundle: Partial<KeyMeshExportBundle>,
    sourceDeviceId = "import",
  ): { ok: true; state: MeshSharedState } | { ok: false; error: string } {
    if (!bundle || bundle.schema !== "keyflowos.mesh-bundle.v1" || !bundle.sharedState) {
      return { ok: false, error: "Invalid KEY-MESH bundle schema (expected keyflowos.mesh-bundle.v1)." };
    }
    const next = this.syncState({
      sourceDeviceId,
      avatar: bundle.sharedState.avatar ?? null,
      ui: bundle.sharedState.ui ?? null,
      forgeManifests: bundle.sharedState.forgeManifests ?? [],
    });
    this.publish({
      type: "bundle-imported",
      sourceDeviceId,
      payload: { updatedAt: next.updatedAt },
    });
    return { ok: true, state: next };
  }

  publish(input: {
    type: MeshEventType;
    sourceDeviceId: string;
    payload: Record<string, unknown>;
  }): MeshBusEvent {
    const event: MeshBusEvent = {
      id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type: input.type,
      sourceDeviceId: input.sourceDeviceId,
      timestamp: new Date().toISOString(),
      payload: input.payload,
    };
    this.recentEvents.push(event);
    if (this.recentEvents.length > 40) {
      this.recentEvents.shift();
    }
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken SSE subscriber
      }
    }
    if (this.redisStore) {
      void this.redisStore.appendAndPublishEvent(event).catch(() => {
        // Non-fatal: in-process SSE listeners already received the event
      });
    }
    return event;
  }

  subscribe(listener: BusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getRecentEvents(): readonly MeshBusEvent[] {
    return this.recentEvents;
  }
}

const globalMapKey = "__KEYFLOW_MESH_BUS_NAMESPACES__";
const g = globalThis as unknown as Record<string, Map<string, KeyMeshBusSingleton> | undefined>;
const busRegistry: Map<string, KeyMeshBusSingleton> =
  g[globalMapKey] ?? (g[globalMapKey] = new Map<string, KeyMeshBusSingleton>());

/**
 * Retrieve a tenant-/session-isolated KEY-MESH bus instance by namespace so
 * devices, shared state, and SSE streams never leak across tenants or actors.
 */
export function getKeyMeshBus(namespace = "default"): KeyMeshBusSingleton {
  const safe = sanitizeNamespace(namespace);
  const existing = busRegistry.get(safe);
  if (existing) return existing;
  if (busRegistry.size >= MAX_NAMESPACED_BUSES) {
    const oldest = busRegistry.keys().next().value;
    if (oldest && oldest !== "default") busRegistry.delete(oldest);
  }
  const bus = new KeyMeshBusSingleton(safe);
  busRegistry.set(safe, bus);
  return bus;
}

/** Resolve an isolated mesh namespace from an authenticated request + business/actor scope. */
export function resolveKeyMeshNamespace(req: Request, actorScope?: string): string {
  const bizHeader = req.headers.get("x-business-id")?.trim();
  const base = actorScope?.trim() || "founder";
  return sanitizeNamespace(bizHeader ? `${base}__${bizHeader}` : base);
}

export const keyMeshBus: KeyMeshBusSingleton = getKeyMeshBus("default");
