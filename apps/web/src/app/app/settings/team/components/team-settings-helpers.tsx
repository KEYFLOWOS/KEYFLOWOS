"use client";

import { Users, Shield, Crown, Eye, Edit3, Lock, Unlock } from "lucide-react";
import { getCachedUser } from "@/lib/workspace";

export type TeamMember = {
  id: string;
  role: string;
  userId: string;
  /** SWP-TEAM-INVITE-SERVER (V1-63): an invite nobody has signed in as yet. It is not a member until then. */
  invitePending?: boolean;
  permissionScopes: Record<string, string>;
  maxApprovalTier: number;
  activeTasks?: number;
  recentActions?: ActivityItem[];
  orgUnit?: string | null;
  jobRole?: string | null;
  orgUnitId?: string | null;
  jobRoleId?: string | null;
  user: {
    id: string;
    email: string;
    name: string | null;
    firstName?: string | null;
    lastName?: string | null;
    avatarUrl?: string | null;
  };
};

export type ActivityItem = {
  id: string;
  userId: string;
  module: string;
  action: string;
  title: string;
  detail?: string;
  entityType?: string;
  entityId?: string;

  meta?: Record<string, unknown>;
  createdAt: string;
};

export type DashboardData = {
  members: TeamMember[];
  totalMembers: number;
  recentActivity: ActivityItem[];
  permissionModules: string[];
};

export const ROLES = ["ADMIN", "STAFF"];

export const PERMISSION_LEVELS = ["none", "read", "write", "admin"] as const;

export const APPROVAL_TIERS = [0, 1, 2, 3, 4];

export const TABS = ["members", "activity", "permissions"] as const;

export type Tab = typeof TABS[number];

export const PERMISSION_MODULES = [
  { key: "crm", label: "CRM / Clients" },
  { key: "revenue", label: "Revenue" },
  { key: "bookings", label: "Bookings" },
  { key: "projects", label: "Projects" },
  { key: "content", label: "Content" },
  { key: "expenses", label: "Expenses" },
  { key: "automations", label: "Automations" },
  { key: "storefront", label: "Storefront" },
  { key: "settings", label: "Settings" },
  { key: "ai", label: "AI / Copilot" },
  { key: "team", label: "Team" },
  { key: "analytics", label: "Analytics" },
  { key: "operations", label: "Operations" },
  { key: "connect", label: "Integrations" },
];

/**
 * R0-ID-WEB-AUTHORITY-UX (V1-07 review CR-REG-1): the invite form's defaults are
 * the server's role defaults (apps/server/src/core/authority/module-vocabulary.ts
 * ROLE_DEFAULT_SCOPES) over the same 14 canonical modules, key for key. The server
 * reads a key missing from an explicit map as 'none', so an 11-key map left an
 * invited ADMIN without analytics and operations, and that ADMIN was then refused
 * (correctly, under the grantor ceiling) when inviting a STAFF with server
 * defaults. `connect` is none for every role, as on the server; it is reachable
 * only through an explicit grant. Pinned by
 * __tests__/invite-default-scopes.test.tsx against the server constant.
 */
export const NONE_FOR_EVERY_ROLE = ["connect"];

export const STAFF_DENIED = ["settings", "team", "ai"];

export function roleDefaults(level: (key: string) => string): Record<string, string> {
  return Object.fromEntries(
    PERMISSION_MODULES.map((m) => [m.key, NONE_FOR_EVERY_ROLE.includes(m.key) ? "none" : level(m.key)]),
  );
}

export const DEFAULT_SCOPES: Record<string, Record<string, string>> = {
  OWNER: roleDefaults(() => "admin"),
  ADMIN: roleDefaults((key) => (key === "team" ? "write" : "admin")),
  // SWEEP-P0-FOLLOWUP, staffbookings ruling: staff handle bookings by default (bookings write), as on the server.
  STAFF: roleDefaults((key) => (STAFF_DENIED.includes(key) ? "none" : key === "bookings" ? "write" : "read")),
};

export const DEFAULT_TIERS: Record<string, number> = { OWNER: 4, ADMIN: 3, STAFF: 0 };

/**
 * SWP-TEAM-WEB (journey J2): the invite form's role choices. Admin and Staff are the server's two invitable roles with
 * their role defaults; Front desk and Bookkeeper are presets over the same vocabulary, with no server change: each is
 * the STAFF role with the STAFF default level for its own modules and none for every other canonical module, tier 0.
 *
 *   Staff       STAFF, the STAFF role defaults (bookings write; crm, revenue, expenses and the rest read; settings,
 *               team, ai and connect none), tier 0
 *   Admin       ADMIN, the ADMIN role defaults (team write, connect none, every other module admin), tier 3
 *   Front desk  STAFF, bookings write and crm read, every other module none, tier 0 (no money, settings or team)
 *   Bookkeeper  STAFF, revenue read and expenses read, every other module none, tier 0 (no settings or team)
 *
 * The choice's `value` is what the form keeps; the invite sends `role` and the preset's map. An inviter narrower than
 * a preset still starts at the preset capped at its own access (inviteDefaults), as for the two roles.
 */
export type InviteChoice = { value: string; label: string; role: "ADMIN" | "STAFF"; scopes: Record<string, string>; tier: number };

export const onlyModules = (levels: Record<string, string>) =>
  Object.fromEntries(PERMISSION_MODULES.map((m) => [m.key, levels[m.key] ?? "none"]));

export const INVITE_CHOICES: InviteChoice[] = [
  { value: "STAFF", label: "Staff", role: "STAFF", scopes: DEFAULT_SCOPES.STAFF, tier: DEFAULT_TIERS.STAFF },
  { value: "ADMIN", label: "Admin", role: "ADMIN", scopes: DEFAULT_SCOPES.ADMIN, tier: DEFAULT_TIERS.ADMIN },
  {
    value: "FRONT_DESK",
    label: "Front desk",
    role: "STAFF",
    scopes: onlyModules({ bookings: DEFAULT_SCOPES.STAFF.bookings, crm: DEFAULT_SCOPES.STAFF.crm }),
    tier: DEFAULT_TIERS.STAFF,
  },
  {
    value: "BOOKKEEPER",
    label: "Bookkeeper",
    role: "STAFF",
    scopes: onlyModules({ revenue: DEFAULT_SCOPES.STAFF.revenue, expenses: DEFAULT_SCOPES.STAFF.expenses }),
    tier: DEFAULT_TIERS.STAFF,
  },
];

/** The invite form's starting choice, and the one it returns to after each invite (BUG-115, journey J3). */
export const DEFAULT_INVITE_CHOICE = "STAFF";

export const inviteChoice = (value: string): InviteChoice =>
  INVITE_CHOICES.find((c) => c.value === value) ?? INVITE_CHOICES[0];

/**
 * legacyaccess ruling (D-179): the invite form before R0-ID-WEB-AUTHORITY-UX had 11 modules, without analytics,
 * operations and connect, and the server reads a key missing from an explicit map as none. A member invited through it
 * holds an explicit map that names neither analytics nor operations: they stay refused until the owner grants them on
 * this page. Nothing is granted by itself. A map that names them, even at none, is the owner's own choice.
 */
export const LEGACY_MISSING = ["analytics", "operations"] as const;

/** The old form's eleven modules: it always sent all of them. */
export const LEGACY_FORM_MODULES = ["crm", "revenue", "bookings", "projects", "content", "expenses", "automations", "storefront", "settings", "ai", "team"];

/**
 * Exactly the old form's shape (repair round 1, SEC-TW-M2 / COR-TW-3): a plain map naming all eleven of its modules and
 * neither analytics nor operations. An empty or partial map, an array, or a map missing only one of the two is not it.
 */
export function isLegacyFormMap(scopes: unknown): boolean {
  if (!scopes || typeof scopes !== "object" || Array.isArray(scopes)) return false;
  return LEGACY_FORM_MODULES.every((key) => Object.hasOwn(scopes, key)) && LEGACY_MISSING.every((key) => !Object.hasOwn(scopes, key));
}

/**
 * R0-ID-WEB-AUTHORITY-UX review repairs (SEC-UX-1, CR-1): the server refuses an
 * invite above the inviter's own authority (K2, IdentityService.authorityExcess)
 * with 403 "You cannot grant more authority than your own". An ADMIN invited
 * through the earlier 11-key form holds analytics and operations at none, so the
 * 14-module defaults above are over its ceiling. The form therefore starts a
 * bounded inviter at the role defaults capped at its own level in each module
 * and its own approval tier, says which ones it lowered, and on a ceiling
 * refusal names each module above the inviter's own access. The server's rule
 * is not changed: an inviter can still raise any row and is then refused.
 *
 * Levels and roles rank as the server ranks them (module-vocabulary LEVEL_RANK,
 * IdentityService ROLE_RANK); a module missing from an explicit map is none.
 */
export const LEVEL_RANK: Record<string, number> = { none: 0, read: 1, write: 2, admin: 3 };

export const ROLE_RANK: Record<string, number> = { STAFF: 0, ADMIN: 1, OWNER: 2 };

export const isLevel = (level: unknown): level is string => typeof level === "string" && Object.hasOwn(LEVEL_RANK, level);

export const levelRank = (level: unknown) => (isLevel(level) ? LEVEL_RANK[level] : 0);

export const roleRank = (role: string) => (Object.hasOwn(ROLE_RANK, role) ? ROLE_RANK[role] : 0);

export const ownLevel = (scopes: Record<string, string>, key: string) => (isLevel(scopes[key]) ? scopes[key] : "none");

export const moduleLabel = (key: string) => PERMISSION_MODULES.find((m) => m.key === key)?.label ?? key;

export const roleLabel = (role: string) => INVITE_CHOICES.find((c) => c.value === role)?.label ?? roleConfig[role]?.label ?? role;

/** The signed-in inviter's own authority, when the server bounds it; null for the OWNER, a SUPER_ADMIN, or an inviter the page cannot find. */
export type InviterEnvelope = { role: string; scopes: Record<string, string>; tier: number };

export function inviterEnvelope(members: TeamMember[]): InviterEnvelope | null {
  const me = getCachedUser();
  if (!me?.id || me.role === "SUPER_ADMIN") return null;
  const own = members.find((m) => m.userId === me.id);
  if (!own || own.role === "OWNER") return null;
  return { role: own.role, scopes: effectiveScopes(own), tier: own.maxApprovalTier ?? 0 };
}

export function sameEnvelope(a: InviterEnvelope | null, b: InviterEnvelope | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function joinNames(names: string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The choice's role defaults or preset, capped at the inviter's own authority, and the rows that were lowered. */
export function inviteDefaults(choice: string, inviter: InviterEnvelope | null) {
  const { scopes, tier } = inviteChoice(choice);
  if (!inviter) return { scopes, tier, lowered: [] as string[] };
  const lowered: string[] = [];
  const capped = Object.fromEntries(
    Object.entries(scopes).map(([key, level]) => {
      const own = ownLevel(inviter.scopes, key);
      if (levelRank(level) <= levelRank(own)) return [key, level];
      lowered.push(moduleLabel(key));
      return [key, own];
    }),
  );
  if (tier > inviter.tier) lowered.push("Approval tier");
  return { scopes: capped, tier: Math.min(tier, inviter.tier), lowered };
}

/** Each part of an invite above the inviter's own authority, worded for the refusal toast. */
export function authorityExcess(role: string, scopes: Record<string, string>, tier: number, inviter: InviterEnvelope | null): string[] {
  if (!inviter) return [];
  const excess: string[] = [];
  if (roleRank(role) > roleRank(inviter.role)) excess.push(`the ${roleLabel(role)} role (yours: ${roleLabel(inviter.role)})`);
  for (const mod of PERMISSION_MODULES) {
    const own = ownLevel(inviter.scopes, mod.key);
    if (levelRank(scopes[mod.key]) > levelRank(own)) excess.push(`${mod.label} ${scopes[mod.key]} (yours: ${own})`);
  }
  if (tier > inviter.tier) excess.push(`Approval tier ${tier} (yours: ${inviter.tier})`);
  return excess;
}

/**
 * Repair round 2 (SEC-TW-R1): a guard's refusal, in any of its sentences: ModuleScopeGuard's, and BusinessGuard's for a
 * member who is no longer in the business. A reload refused like this (or with any 403) drops the team from the
 * screen; only a 5xx, a network failure or an empty error keeps the last good list.
 */
export const GUARD_REFUSAL = /no access to this business|not a member of this business|insufficient permissions/i;

/**
 * A member's map as the server reads it (memberModuleLevel, COR-TW-R2-2): its stored map when that is any object, else
 * its role's defaults.
 */
export function effectiveScopes(member: { role: string; permissionScopes?: unknown }): Record<string, string> {
  return member.permissionScopes && typeof member.permissionScopes === "object"
    ? (member.permissionScopes as Record<string, string>)
    : DEFAULT_SCOPES[member.role] ?? DEFAULT_SCOPES.STAFF;
}

export const roleConfig: Record<string, { label: string; color: string; icon: typeof Shield }> = {
  OWNER: { label: "Owner", color: "bg-amber-500/20 text-amber-300 border-amber-500/30", icon: Crown },
  ADMIN: { label: "Admin", color: "bg-blue-500/20 text-blue-300 border-blue-500/30", icon: Shield },
  STAFF: { label: "Staff", color: "bg-muted/40 text-muted-foreground border-border/40", icon: Users },
};

export const levelIcon: Record<string, typeof Eye> = {
  none: Lock,
  read: Eye,
  write: Edit3,
  admin: Unlock,
};

export const levelColor: Record<string, string> = {
  none: "text-zinc-500",
  read: "text-blue-400",
  write: "text-emerald-400",
  admin: "text-amber-400",
};

export const moduleColor: Record<string, string> = {
  team: "text-[#F97316]",
  crm: "text-blue-400",
  revenue: "text-emerald-400",
  bookings: "text-violet-400",
  projects: "text-cyan-400",
  content: "text-pink-400",
  expenses: "text-red-400",
  automations: "text-amber-400",
  ai: "text-purple-400",
  settings: "text-zinc-400",
  storefront: "text-teal-400",
  analytics: "text-indigo-400",
  operations: "text-lime-400",
  connect: "text-sky-400",
};

export function getDisplayName(member: TeamMember) {
  if (member.user.firstName && member.user.lastName) return `${member.user.firstName} ${member.user.lastName}`;
  return member.user.name || member.user.email.split("@")[0];
}

export function formatTimeAgo(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-TT", { month: "short", day: "numeric" });
}
