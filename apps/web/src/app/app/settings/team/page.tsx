"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Users, UserPlus, CheckCircle2, Mail, Shield, Activity, ChevronRight, Zap, Network } from "lucide-react";
import { Button, Input } from "@keyflow/ui";
import { getCachedUser, getStoredBusinessId } from "@/lib/workspace";
import { apiGet, apiPostSimple as apiPost, apiDelete, apiPatch } from "@/lib/api";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { NoAccessState } from "@/components/ui/no-access-state";
import { readState, type ReadState } from "@/lib/failure-kit";
import { PERMISSION_MODULES, DEFAULT_SCOPES, DEFAULT_TIERS, roleConfig, ownLevel, levelRank, moduleLabel, roleRank, GUARD_REFUSAL, inviterEnvelope, sameEnvelope, LEGACY_MISSING, getDisplayName, effectiveScopes, LEVEL_RANK, joinNames, PERMISSION_LEVELS, levelColor, APPROVAL_TIERS, TABS, levelIcon, type InviteChoice, type InviterEnvelope, type Tab, type DashboardData, type TeamMember, type ActivityItem } from "./components/team-settings-helpers";
import { SkeletonTeam, MemberCard, PermissionEditor, ActivityFeed } from "./components/team-settings-sections";
import { CredentialsCommissionPanel } from "./components/credentials-commission-panel";

const onlyModules = (levels: Record<string, string>) =>
  Object.fromEntries(PERMISSION_MODULES.map((m) => [m.key, levels[m.key] ?? "none"]));

const INVITE_CHOICES: InviteChoice[] = [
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
const DEFAULT_INVITE_CHOICE = "STAFF";

const inviteChoice = (value: string): InviteChoice =>
  INVITE_CHOICES.find((c) => c.value === value) ?? INVITE_CHOICES[0];

const roleLabel = (role: string) => INVITE_CHOICES.find((c) => c.value === role)?.label ?? roleConfig[role]?.label ?? role;

/** The choice's role defaults or preset, capped at the inviter's own authority, and the rows that were lowered. */
function inviteDefaults(choice: string, inviter: InviterEnvelope | null) {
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
function authorityExcess(role: string, scopes: Record<string, string>, tier: number, inviter: InviterEnvelope | null): string[] {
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

const CEILING_REFUSAL = /more authority than your own/i;

export default function TeamSettingsPage() {
  const [activeTab, setActiveTab] = useState<Tab>("members");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  // FAILURE-KIT: what the team read answered. A refusal is "no access", a failed load says so; neither is an empty team.
  const [teamRead, setTeamRead] = useState<ReadState>({ kind: "ok" });
  // COR-TW-4: once the team has loaded, a reload that fails keeps it on screen and says so here, with Try again.
  const [reloadError, setReloadError] = useState<string | null>(null);
  const loadedOnce = useRef(false);
  // Bumped by a refusal, so an activity answer that was out when it came changes nothing.
  const readEpoch = useRef(0);
  const [loading, setLoading] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState(DEFAULT_INVITE_CHOICE);
  const [inviteScopes, setInviteScopes] = useState<Record<string, string>>({});
  const [inviteTier, setInviteTier] = useState(0);
  const [inviter, setInviter] = useState<InviterEnvelope | null>(null);
  const [inviteLowered, setInviteLowered] = useState<string[]>([]);
  const [showInvite, setShowInvite] = useState(false);
  const [showAdvancedInvite, setShowAdvancedInvite] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<{ membershipId: string; name: string } | null>(null);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [moduleFilter, setModuleFilter] = useState("");
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);

  const loadDashboard = useCallback(async () => {
    const businessId = getStoredBusinessId();
    if (!businessId) { setLoading(false); return; }
    const res = await apiGet<DashboardData>(`/identity/businesses/${businessId}/team/dashboard`);
    const state = readState(res, { what: "your team" });
    const refused = res?.status === 403 || (typeof res?.error === "string" && GUARD_REFUSAL.test(res.error));
    if (state.kind === "failed" && loadedOnce.current && !refused) {
      setReloadError(state.message);
      setLoading(false);
      return;
    }
    setReloadError(null);
    setTeamRead(state);
    if (state.kind !== "ok") {
      // A refusal, or a first load that failed: nothing of the team stays on screen or in what was open.
      readEpoch.current += 1;
      setDashboard(null);
      setActivityItems([]);
      setEditingMember(null);
      setConfirmRemove(null);
      setShowInvite(false);
      setShowAdvancedInvite(false);
      setInviter(null);
      loadedOnce.current = false;
    }
    if (state.kind === "ok" && res.data) {
      loadedOnce.current = true;
      setDashboard(res.data);
      setActivityItems(res.data.recentActivity);
      // Kept by value, so a reload with the same envelope does not reset the inviter's edits.
      const next = inviterEnvelope(res.data.members ?? []);
      setInviter((prev) => (sameEnvelope(prev, next) ? prev : next));
    }
    setLoading(false);
  }, []);

  const loadActivity = useCallback(async (mod?: string) => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const params = new URLSearchParams({ limit: "50" });
    if (mod) params.set("module", mod);
    const epoch = readEpoch.current;
    const res = await apiGet<{ items: ActivityItem[]; total: number }>(
      `/identity/businesses/${businessId}/team/activity?${params.toString()}`
    );
    if (epoch !== readEpoch.current) return;
    if (res.data) setActivityItems(res.data.items);
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs external or derived state into local component state
  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs external or derived state into local component state
    if (activeTab === "activity") loadActivity(moduleFilter || undefined);
  }, [activeTab, moduleFilter, loadActivity]);

  const startInviteAt = useCallback((choice: string, from: InviterEnvelope | null) => {
    const start = inviteDefaults(choice, from);
    setInviteScopes(start.scopes);
    setInviteTier(start.tier);
    setInviteLowered(start.lowered);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs external or derived state into local component state
    startInviteAt(inviteRole, inviter);
  }, [inviteRole, inviter, startInviteAt]);

  const handleInvite = async () => {
    const businessId = getStoredBusinessId();
    // One address in any letters (journey J1): the invite is sent trimmed and in lower case.
    const email = inviteEmail.trim().toLowerCase();
    if (!businessId || !email) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Please enter a valid email address");
      return;
    }
    setInviting(true);

    const choice = inviteChoice(inviteRole);
    const payload: Record<string, unknown> = {
      email,
      role: choice.role,
      scopes: inviteScopes,
      maxApprovalTier: inviteTier,
    };
    const res = await apiPost(`/identity/businesses/${businessId}/team`, payload);
    setInviting(false);
    if (res.error) {
      // A ceiling refusal names no module; name each one above the inviter's own access.
      const excess = res.status === 403 && CEILING_REFUSAL.test(res.error)
        ? authorityExcess(choice.role, inviteScopes, inviteTier, inviter)
        : [];
      toast.error(
        excess.length > 0
          ? `${res.error.replace(/\.$/, "")}: ${excess.join(", ")}. Lower ${excess.length === 1 ? "it" : "them"} under Set permissions, or ask the business owner to raise your own access.`
          : res.error || "Failed to invite team member",
      );
    } else {
      toast.success("Team member invited");
      setInviteEmail("");
      // BUG-115 (journey J3): the next invite starts at the default role and its defaults, not the last one's.
      setInviteRole(DEFAULT_INVITE_CHOICE);
      startInviteAt(DEFAULT_INVITE_CHOICE, inviter);
      // The form stays open for the next invite (journey J2 sends three in a row); a closing form lost what was typed.
      setShowAdvancedInvite(false);
      loadDashboard();
    }
  };

  const handleRemove = async (membershipId: string) => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const res = await apiDelete(`/identity/businesses/${businessId}/team/${membershipId}`);
    if (res.error) {
      toast.error(res.error || "Failed to remove team member");
    } else {
      toast.success("Team member removed");
      loadDashboard();
    }
  };

  const handleRoleChange = async (membershipId: string, newRole: string) => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const res = await apiPatch(`/identity/businesses/${businessId}/team/${membershipId}`, { role: newRole });
    if (res.error) {
      toast.error(res.error || "Failed to update role");
    } else {
      toast.success("Role updated");
      loadDashboard();
    }
  };

  const handleSavePermissions = async (membershipId: string, scopes: Record<string, string>, maxApprovalTier: number) => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const res = await apiPatch(`/identity/businesses/${businessId}/team/${membershipId}/permissions`, {
      scopes,
      maxApprovalTier,
    });
    if (res.error) {
      toast.error(res.error || "Failed to update permissions");
    } else {
      toast.success("Permissions updated");
      setEditingMember(null);
      loadDashboard();
    }
  };

  /** D-179: the owner's one click for a member from the old 11-item form: analytics and operations at its role's default. */
  const handleGrantLegacy = async (member: TeamMember) => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const defaults = DEFAULT_SCOPES[member.role] ?? DEFAULT_SCOPES.STAFF;
    const scopes = { ...member.permissionScopes };
    for (const key of LEGACY_MISSING) scopes[key] = defaults[key];
    const res = await apiPatch(`/identity/businesses/${businessId}/team/${member.id}/permissions`, {
      scopes,
      maxApprovalTier: member.maxApprovalTier,
    });
    if (res.error) {
      toast.error(res.error || "Failed to grant Analytics and Operations");
    } else {
      toast.success(`Analytics and Operations granted to ${getDisplayName(member)}`);
      loadDashboard();
    }
  };

  if (loading) return <SkeletonTeam />;

  if (teamRead.kind !== "ok") {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2">
            <Users className="h-5 w-5 text-[#F97316]" />
            Team
          </h1>
        </div>
        {teamRead.kind === "no-access" ? (
          <NoAccessState message={teamRead.message} what="your team" />
        ) : (
          <div role="alert" className="kf-card p-6 space-y-3 text-sm">
            <p>{teamRead.message}</p>
            <Button size="sm" variant="subtle" onClick={() => { setLoading(true); loadDashboard(); }}>
              Try again
            </Button>
          </div>
        )}
      </div>
    );
  }

  const members = dashboard?.members ?? [];
  // BUG-116 (journey J4): a pending invite is not a member yet, so it is not counted as one.
  const joined = members.filter((m) => !m.invitePending);
  const ownerCount = joined.filter((m) => m.role === "OWNER").length;
  const adminCount = joined.filter((m) => m.role === "ADMIN").length;
  const staffCount = joined.filter((m) => m.role === "STAFF").length;
  const invitedCount = members.length - joined.length;
  const me = getCachedUser();
  const myRow = me?.id ? members.find((m) => m.userId === me.id) : undefined;
  const viewerIsOwner = myRow?.role === "OWNER";
  // SEC-TW-M1: the server refuses an invite below team write (403), so the form is not offered there. A viewer the
  // page cannot find in the list keeps it: the server is the authority, and its refusal is shown as it is.
  // SEC-TW-R2 (judged acceptable): with no cached user, or one absent from the list, the form stays; the server refuses.
  const canInvite =
    me?.role === "SUPER_ADMIN" ||
    !myRow ||
    myRow.role === "OWNER" ||
    levelRank(ownLevel(effectiveScopes(myRow), "team")) >= LEVEL_RANK.write;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-5"
    >
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2">
            <Users className="h-5 w-5 text-[#F97316]" />
            Team
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage your team, permissions, and activity
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">{ownerCount} owner</span>
            <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">{adminCount} admin</span>
            <span className="px-2 py-0.5 rounded bg-muted/20 text-muted-foreground border border-border/30">{staffCount} staff</span>
            {invitedCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">{invitedCount} invited</span>
            )}
          </div>
          <Link
            href="/app/structure?tab=assignments"
            className="inline-flex items-center justify-center rounded-md px-3 py-1.5 text-xs font-medium bg-muted/40 hover:bg-muted/60 text-foreground border border-border/50 transition-colors"
          >
            <Network className="h-3.5 w-3.5 mr-1.5" />
            Structure
          </Link>
          {canInvite && (
            <Button size="sm" onClick={() => setShowInvite(!showInvite)}>
              <UserPlus className="h-3.5 w-3.5 mr-1.5" />
              Invite
            </Button>
          )}
        </div>
      </div>

      {reloadError && (
        <div role="alert" className="kf-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs border border-amber-500/30">
          <span>{reloadError} The team below is as it was last loaded.</span>
          <Button size="sm" variant="subtle" onClick={() => loadDashboard()}>
            Try again
          </Button>
        </div>
      )}

      <AnimatePresence>
        {canInvite && showInvite && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="kf-card p-4 space-y-3 border border-[#F97316]/20">
              <div className="flex items-center gap-2 text-sm font-medium">
                <UserPlus className="h-4 w-4 text-[#F97316]" />
                Invite Team Member
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-10"
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@email.com"
                    aria-label="Team member email"
                    onKeyDown={(e) => e.key === "Enter" && handleInvite()}
                  />
                </div>
                <select
                  className="rounded-lg border border-border/60 bg-[#111113] px-3 py-2 text-sm min-w-[100px] focus:outline-none focus:ring-1 focus:ring-[#F97316]/40"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  aria-label="Select role"
                >
                  {INVITE_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <Button onClick={handleInvite} disabled={inviting || !inviteEmail.trim()}>
                  {inviting ? "Inviting..." : "Send Invite"}
                </Button>
              </div>
              {inviteLowered.length > 0 && (
                <p role="status" className="text-[11px] text-amber-300/90 leading-snug">
                  {joinNames(inviteLowered)} {inviteLowered.length === 1 ? "starts" : "start"} at your own access,
                  below the {roleLabel(inviteRole)} defaults: an invite cannot grant more authority than your own.
                  The business owner can raise your access with Edit permissions on your member card.
                </p>
              )}
              <div className="pt-1">
                <button
                  onClick={() => setShowAdvancedInvite(!showAdvancedInvite)}
                  className="flex items-center gap-1.5 text-[10px] text-muted-foreground hover:text-white transition-colors"
                >
                  <ChevronRight className={`h-3 w-3 transition-transform ${showAdvancedInvite ? "rotate-90" : ""}`} />
                  {/* One text: the build dropped the space between a {Hide/Set} expression and the words after it (BUG-135). */}
                  {`${showAdvancedInvite ? "Hide" : "Set"} permissions & approval tier`}
                </button>
              </div>

              <AnimatePresence>
                {showAdvancedInvite && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden space-y-3 pt-2 border-t border-border/30"
                  >
                    <div className="text-[10px] text-muted-foreground font-medium">Permission Preview</div>
                    <div className="space-y-0.5">
                      <div className="grid grid-cols-[1fr_repeat(4,48px)] gap-1 text-[10px] text-muted-foreground font-medium px-2 pb-1">
                        <span>Module</span>
                        {PERMISSION_LEVELS.map((level) => (
                          <span key={level} className={`text-center ${levelColor[level]}`}>{level}</span>
                        ))}
                      </div>
                      {PERMISSION_MODULES.map((mod) => (
                        <div key={mod.key} className="grid grid-cols-[1fr_repeat(4,48px)] gap-1 items-center px-2 py-1 rounded hover:bg-muted/10">
                          <span className="text-[11px]">{mod.label}</span>
                          {PERMISSION_LEVELS.map((level) => (
                            <button
                              key={level}
                              onClick={() => setInviteScopes((prev) => ({ ...prev, [mod.key]: level }))}
                              className={`h-6 w-6 mx-auto rounded border transition-all ${
                                inviteScopes[mod.key] === level
                                  ? `${levelColor[level]} border-current bg-current/10 ring-1 ring-current/30`
                                  : "border-border/30 hover:border-border/60"
                              }`}
                              aria-label={`Set ${mod.label} to ${level}`}
                            >
                              {inviteScopes[mod.key] === level && <CheckCircle2 className="h-3 w-3 mx-auto" />}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <Zap className="h-3.5 w-3.5 text-purple-400" />
                      <span className="text-[11px]">Approval Tier</span>
                      <select
                        className="rounded-lg border border-border/60 bg-[#111113] px-2 py-1 text-[11px] ml-1 focus:outline-none focus:ring-1 focus:ring-purple-400/40"
                        value={inviteTier}
                        onChange={(e) => setInviteTier(parseInt(e.target.value))}
                      >
                        {APPROVAL_TIERS.map((t) => (
                          <option key={t} value={t}>Tier {t}{t === 0 ? " (None)" : t === 4 ? " (All)" : ""}</option>
                        ))}
                      </select>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-1 border-b border-border/30 -mx-1">
        {TABS.map((tab) => {
          const tabIcons = { members: Users, activity: Activity, permissions: Shield };
          const TabIcon = tabIcons[tab];
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium capitalize border-b-2 transition-colors ${
                activeTab === tab
                  ? "border-[#F97316] text-white"
                  : "border-transparent text-muted-foreground hover:text-white hover:border-border/60"
              }`}
            >
              <TabIcon className="h-3.5 w-3.5" />
              {tab}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === "members" && (
          <motion.div
            key="members"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="space-y-3"
          >
            {members.length === 0 ? (
              <div className="kf-card p-8 text-center">
                <Users className="h-10 w-10 mx-auto text-muted-foreground/50 mb-3" />
                <h3 className="text-sm font-medium mb-1">No Team Members Yet</h3>
                <p className="text-xs text-muted-foreground">Invite your first team member to get started.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {members.map((member) => (
                  <MemberCard
                    key={member.id}
                    member={member}
                    onRoleChange={handleRoleChange}
                    onRemove={(id, name) => setConfirmRemove({ membershipId: id, name })}
                    onEditPermissions={(m) => setEditingMember(m)}
                    onGrantLegacy={viewerIsOwner ? handleGrantLegacy : undefined}
                  />
                ))}
              </div>
            )}

            <AnimatePresence>
              {editingMember && (
                <PermissionEditor
                  member={editingMember}
                  onSave={handleSavePermissions}
                  onClose={() => setEditingMember(null)}
                />
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {activeTab === "activity" && (
          <motion.div
            key="activity"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <ActivityFeed
              activities={activityItems}
              members={members}
              moduleFilter={moduleFilter}
              onModuleFilter={(m) => setModuleFilter(m)}
            />
          </motion.div>
        )}

        {activeTab === "permissions" && (
          <motion.div
            key="permissions"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="space-y-4"
          >
            <div className="kf-card p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Shield className="h-4 w-4 text-[#F97316]" />
                Permission Overview
              </div>
              <p className="text-xs text-muted-foreground">
                Each module can be set to none, read, write, or admin access per team member. Approval tiers control which AI actions a member can approve.
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/30">
                      <th className="text-left py-2 px-2 text-muted-foreground font-medium">Member</th>
                      <th className="text-center py-2 px-1 text-muted-foreground font-medium">Role</th>
                      <th className="text-center py-2 px-1 text-muted-foreground font-medium">Tier</th>
                      {PERMISSION_MODULES.map((mod) => (
                        <th key={mod.key} className="text-center py-2 px-1 text-muted-foreground font-medium whitespace-nowrap">
                          {mod.label.split(" ")[0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => {
                      const displayName = getDisplayName(member);
                      return (
                        <tr key={member.id} className="border-b border-border/20 hover:bg-muted/5">
                          <td className="py-2 px-2 font-medium truncate max-w-[120px]">{displayName}</td>
                          <td className="py-2 px-1 text-center">
                            <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] border ${(roleConfig[member.role] || roleConfig.STAFF).color}`}>
                              {member.role}
                            </span>
                          </td>
                          <td className="py-2 px-1 text-center">
                            <span className="text-purple-400">{member.maxApprovalTier}</span>
                          </td>
                          {PERMISSION_MODULES.map((mod) => {
                            const level = ownLevel(effectiveScopes(member), mod.key);
                            const Icon = levelIcon[level];
                            return (
                              <td key={mod.key} className="py-2 px-1 text-center">
                                <Icon className={`h-3.5 w-3.5 mx-auto ${levelColor[level]}`} />
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="kf-card p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Zap className="h-4 w-4 text-purple-400" />
                Approval Tier Guide
              </div>
              <div className="grid grid-cols-5 gap-2">
                {APPROVAL_TIERS.map((t) => (
                  <div
                    key={t}
                    className="rounded-lg border border-border/30 p-3 text-center space-y-1"
                  >
                    <div className="text-lg font-bold text-purple-400">{t}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {t === 0 && "No approvals"}
                      {t === 1 && "Low-risk only"}
                      {t === 2 && "Standard ops"}
                      {t === 3 && "High-impact"}
                      {t === 4 && "Critical / All"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <CredentialsCommissionPanel />

      <ConfirmDialog
        open={!!confirmRemove}
        title="Remove Team Member"
        message={`Are you sure you want to remove ${confirmRemove?.name ?? "this member"} from your team? This action cannot be undone.`}
        confirmLabel="Remove"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={() => {
          if (confirmRemove) handleRemove(confirmRemove.membershipId);
          setConfirmRemove(null);
        }}
        onCancel={() => setConfirmRemove(null)}
      />
    </motion.div>
  );
}
