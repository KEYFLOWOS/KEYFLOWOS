"use client";

import { useSyncExternalStore } from "react";
import {
  isHrefDormantForAdaptivePlan,
  resolveAdaptiveShellNavigation,
  resolveAdaptiveWorkspace,
  type AdaptiveWorkspacePlan,
  type OperationalNeedId,
} from "@keyflow/shared";
import type { HubNavItem, NavItem, NavSection } from "./nav-config";

export const ADAPTIVE_WORKSPACE_STORAGE_KEY = "keyflow.adaptiveWorkspace.v1";
export const ADAPTIVE_WORKSPACE_CHANGED_EVENT = "kf:adaptive-workspace-changed";

export interface PersistedAdaptiveWorkspacePrefs {
  packId: string | null;
  selectedNeeds: OperationalNeedId[];
  plainEnglishNeeds: string;
  /**
   * When true (and the user has selected an archetype or needs profile), dormant capabilities
   * are neatly tucked into a collapsible "Dormant capacity" tray across the global desktop
   * sidebar, mobile drawer, and mobile bottom bar instead of adding clutter everywhere.
   */
  shellFocusEnabled: boolean;
}

const EMPTY_PREFS: PersistedAdaptiveWorkspacePrefs = Object.freeze({
  packId: null,
  selectedNeeds: [],
  plainEnglishNeeds: "",
  shellFocusEnabled: false,
});

let cachedRaw: string | null | undefined;
let cachedSnapshot: PersistedAdaptiveWorkspacePrefs = EMPTY_PREFS;

function parseRawPrefs(raw: string | null): PersistedAdaptiveWorkspacePrefs {
  if (!raw) return EMPTY_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedAdaptiveWorkspacePrefs>;
    const packId = typeof parsed.packId === "string" ? parsed.packId : null;
    const selectedNeeds = Array.isArray(parsed.selectedNeeds)
      ? (parsed.selectedNeeds.filter((x): x is OperationalNeedId => typeof x === "string") as OperationalNeedId[])
      : [];
    const plainEnglishNeeds = typeof parsed.plainEnglishNeeds === "string" ? parsed.plainEnglishNeeds : "";
    const hasConfigured = Boolean(packId || selectedNeeds.length > 0);
    const shellFocusEnabled =
      typeof parsed.shellFocusEnabled === "boolean" ? parsed.shellFocusEnabled : hasConfigured;
    return { packId, selectedNeeds, plainEnglishNeeds, shellFocusEnabled };
  } catch (__nfErr) { console.warn(`[adaptive-workspace-store] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return EMPTY_PREFS;
  }
}

export function readAdaptiveWorkspacePrefs(): PersistedAdaptiveWorkspacePrefs {
  if (typeof window === "undefined") return EMPTY_PREFS;
  try {
    const raw = window.localStorage.getItem(ADAPTIVE_WORKSPACE_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = parseRawPrefs(raw);
    return cachedSnapshot;
  } catch (__nfErr) { console.warn(`[adaptive-workspace-store] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return EMPTY_PREFS;
  }
}

export function writeAdaptiveWorkspacePrefs(next: PersistedAdaptiveWorkspacePrefs): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(ADAPTIVE_WORKSPACE_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedSnapshot = next;
    window.dispatchEvent(new Event(ADAPTIVE_WORKSPACE_CHANGED_EVENT));
  } catch (__nfErr) { console.warn(`[adaptive-workspace-store] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // Ignore storage quota errors in restricted browsers.
  }
}

function subscribeAdaptiveWorkspace(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onChange = () => {
    cachedRaw = undefined;
    listener();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === null || ev.key === ADAPTIVE_WORKSPACE_STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener(ADAPTIVE_WORKSPACE_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(ADAPTIVE_WORKSPACE_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export interface AdaptiveWorkspaceShellState {
  prefs: PersistedAdaptiveWorkspacePrefs;
  plan: AdaptiveWorkspacePlan;
  hasConfiguredProfile: boolean;
  shellFocusActive: boolean;
  setPrefs: (next: PersistedAdaptiveWorkspacePrefs) => void;
  setShellFocusEnabled: (enabled: boolean) => void;
}

export function useAdaptiveWorkspaceShell(): AdaptiveWorkspaceShellState {
  const prefs = useSyncExternalStore(
    subscribeAdaptiveWorkspace,
    readAdaptiveWorkspacePrefs,
    () => EMPTY_PREFS,
  );
  const hasConfiguredProfile = Boolean(prefs.packId || prefs.selectedNeeds.length > 0);
  const plan = resolveAdaptiveWorkspace({
    packId: prefs.packId,
    selectedNeeds: prefs.selectedNeeds.length > 0 ? prefs.selectedNeeds : undefined,
    plainEnglishNeeds: prefs.plainEnglishNeeds || undefined,
  });
  const shellFocusActive = hasConfiguredProfile && prefs.shellFocusEnabled;

  const setPrefs = (next: PersistedAdaptiveWorkspacePrefs) => {
    writeAdaptiveWorkspacePrefs(next);
  };

  const setShellFocusEnabled = (enabled: boolean) => {
    writeAdaptiveWorkspacePrefs({
      ...readAdaptiveWorkspacePrefs(),
      shellFocusEnabled: enabled,
    });
  };

  return {
    prefs,
    plan,
    hasConfiguredProfile,
    shellFocusActive,
    setPrefs,
    setShellFocusEnabled,
  };
}

export function partitionHubsForAdaptiveShell(
  hubs: HubNavItem[],
  plan: AdaptiveWorkspacePlan,
  shellFocusActive: boolean,
  isPrimaryActive?: (hub: HubNavItem) => boolean,
): { activeHubs: HubNavItem[]; dormantHubs: HubNavItem[] } {
  if (!shellFocusActive) {
    return { activeHubs: hubs, dormantHubs: [] };
  }
  const nav = resolveAdaptiveShellNavigation(plan);
  const activeSet = new Set<string>(nav.activeHubIds);
  const activeHubs: HubNavItem[] = [];
  const dormantHubs: HubNavItem[] = [];
  for (const hub of hubs) {
    if (activeSet.has(hub.id) || (isPrimaryActive && isPrimaryActive(hub))) {
      activeHubs.push(hub);
    } else {
      dormantHubs.push(hub);
    }
  }
  return {
    activeHubs: activeHubs.length > 0 ? activeHubs : hubs,
    dormantHubs,
  };
}

export function partitionSectionsForAdaptiveShell(
  sections: NavSection[],
  plan: AdaptiveWorkspacePlan,
  shellFocusActive: boolean,
): { activeSections: NavSection[]; dormantItems: NavItem[] } {
  if (!shellFocusActive) {
    return { activeSections: sections, dormantItems: [] };
  }
  const activeSections: NavSection[] = [];
  const dormantItems: NavItem[] = [];
  for (const section of sections) {
    const kept: NavItem[] = [];
    for (const item of section.items) {
      if (isHrefDormantForAdaptivePlan(item.href, plan)) {
        dormantItems.push(item);
      } else {
        kept.push(item);
      }
    }
    if (kept.length > 0) {
      activeSections.push({ ...section, items: kept });
    }
  }
  return { activeSections, dormantItems };
}

export function partitionNavItemsForAdaptiveShell(
  items: NavItem[],
  plan: AdaptiveWorkspacePlan,
  shellFocusActive: boolean,
): { activeItems: NavItem[]; dormantItems: NavItem[] } {
  if (!shellFocusActive) {
    return { activeItems: items, dormantItems: [] };
  }
  const activeItems: NavItem[] = [];
  const dormantItems: NavItem[] = [];
  for (const item of items) {
    if (isHrefDormantForAdaptivePlan(item.href, plan)) {
      dormantItems.push(item);
    } else {
      activeItems.push(item);
    }
  }
  return { activeItems, dormantItems };
}

export function prioritizeBottomBarHubsForAdaptiveShell(
  bottomBarHubs: HubNavItem[],
  plan: AdaptiveWorkspacePlan,
  shellFocusActive: boolean,
): HubNavItem[] {
  if (!shellFocusActive || bottomBarHubs.length <= 1) {
    return bottomBarHubs;
  }
  const nav = resolveAdaptiveShellNavigation(plan);
  const activeSet = new Set<string>(nav.activeHubIds);
  const active = bottomBarHubs.filter((h) => activeSet.has(h.id));
  const dormant = bottomBarHubs.filter((h) => !activeSet.has(h.id));
  return [...active, ...dormant];
}
