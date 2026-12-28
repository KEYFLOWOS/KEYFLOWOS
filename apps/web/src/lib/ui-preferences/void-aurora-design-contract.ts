/**
 * KEYFLOWOS Canonical UI Design Kernel Contract ("Obsidian Void × Sovereign Aurora").
 *
 * Machine-readable Single Source of Truth that both human engineers and KEY's
 * self-designing UI synthesizer read to ensure every new surface, card, sheet,
 * or 3D viewport automatically obeys the platform's visual, accessibility, and
 * 60fps performance invariants.
 */

export const VOID_AURORA_DESIGN_CONTRACT = {
  version: 1,
  brandMark: "KEYFLOWOS",
  aesthetic: "obsidian-void-sovereign-aurora",
  defaultAvatarPreset: "obsidian-void-keyhole",
  palette: {
    void: "#000000",
    surfaceRail: "#050608",
    surfaceCard: "#08090c",
    surfaceElevated: "#0c0e13",
    foregroundIvory: "#faf8f5",
    mutedSlate: "#a3a3a3",
    solarAmber: "#f97316",
    solarGold: "#fbbf24",
    sovereignTeal: "#14b8a6",
    sovereignCyan: "#2dd4bf",
    hairlineBorder: "rgba(255, 255, 255, 0.08)",
  },
  altitudes: {
    surface: {
      maxPrimaryHubs: 5,
      hubs: ["Today", "Clients", "Money", "Schedule", "Build"],
      renderingMode: "html-css-60fps",
    },
    contextualCanvas: {
      pattern: "split-chat-plus-artifact-preview",
      approvalRule: "explicit-human-in-the-loop",
    },
    spatial3D: {
      maxConcurrentWebGLCanvases: 1,
      authorizedRoutes: ["/", "/auth/login", "/auth/signup", "/admin/login", "/app/genome", "/app/key/chat", "/key-studio", "/key-constellation", "/founder-chamber"],
      fallbackComponent: "KeyHologramEntity",
    },
  },
  mobileErgonomics: {
    minTapTargetPx: 44,
    bottomDockMaxSlots: 5,
    forbidCornerFloatingFabOnMobile: true,
    safeAreaInsetAware: true,
    tabularNumeralsOnMoney: true,
  },
  canonicalPrimitives: [
    "ObsidianGlassCard",
    "KpiMetricTile",
    "StatusPill",
    "Surface",
    "TabNav",
    "PageHeader",
    "WorkspaceShell",
    "KeyHologram3DLazy",
    "KeyHologramEntity",
    "ModuleLauncherSheet",
    "KeyFullChatShellV2",
    "KeyChatPanel",
  ],
  adminModeBoundary: {
    badgeTone: "sovereign-teal",
    switchToUserRoute: "/app",
    adminRoutes: ["/admin", "/founder-chamber", "/key-studio", "/key-constellation"],
  },
} as const;

export type VoidAuroraDesignContract = typeof VOID_AURORA_DESIGN_CONTRACT;
