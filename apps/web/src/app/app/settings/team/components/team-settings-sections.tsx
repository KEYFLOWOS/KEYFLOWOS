"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Trash2, CheckCircle2, Shield, Crown, Activity, Settings2, Zap, Filter } from "lucide-react";
import { Button } from "@keyflow/ui";
import Image from "next/image";
import { getDisplayName, roleConfig, isLegacyFormMap, effectiveScopes, ROLES, PERMISSION_LEVELS, levelIcon, levelColor, PERMISSION_MODULES, APPROVAL_TIERS, moduleColor, formatTimeAgo, type TeamMember, type ActivityItem } from "./team-settings-helpers";

export function SkeletonTeam() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex gap-2 mb-6">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-9 w-28 bg-muted/20 rounded-lg" />
        ))}
      </div>
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3 p-4 rounded-xl border border-border/30">
          <div className="w-10 h-10 rounded-full bg-muted/30" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 bg-muted/30 rounded" />
            <div className="h-3 w-48 bg-muted/20 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Avatar({ member }: { member: TeamMember }) {
  const name = member.user.firstName && member.user.lastName
    ? `${member.user.firstName} ${member.user.lastName}`
    : member.user.name || member.user.email.split("@")[0];
  const initials = name.split(" ").map((n) => n.charAt(0).toUpperCase()).slice(0, 2).join("");

  if (member.user.avatarUrl) {
    return (
      <Image
        src={member.user.avatarUrl}
        alt={name}
        className="h-10 w-10 rounded-xl object-cover shadow-sm"
       width={40} height={40} unoptimized />
    );
  }

  return (
    <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#F97316] to-[#14B8A6] flex items-center justify-center text-white text-sm font-bold shadow-sm">
      {initials}
    </div>
  );
}

export function ScopesSummary({ scopes }: { scopes: Record<string, string> }) {
  const adminCount = Object.values(scopes).filter((v) => v === "admin").length;
  const writeCount = Object.values(scopes).filter((v) => v === "write").length;
  const readCount = Object.values(scopes).filter((v) => v === "read").length;
  const noneCount = Object.values(scopes).filter((v) => v === "none").length;

  return (
    <div className="flex items-center gap-1.5 text-[10px]">
      {adminCount > 0 && (
        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/20">
          {adminCount} admin
        </span>
      )}
      {writeCount > 0 && (
        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
          {writeCount} write
        </span>
      )}
      {readCount > 0 && (
        <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/20">
          {readCount} read
        </span>
      )}
      {noneCount > 0 && (
        <span className="px-1.5 py-0.5 rounded bg-zinc-500/15 text-zinc-500 border border-zinc-500/20">
          {noneCount} none
        </span>
      )}
    </div>
  );
}

export function MemberCard({
  member,
  onRoleChange,
  onRemove,
  onEditPermissions,
  onGrantLegacy,
}: {
  member: TeamMember;
  onRoleChange: (id: string, role: string) => void;
  onRemove: (id: string, name: string) => void;
  onEditPermissions: (member: TeamMember) => void;
  /** The owner's one-click grant for a member from the old 11-item form (D-179); absent for any other viewer. */
  onGrantLegacy?: (member: TeamMember) => void;
}) {
  const displayName = getDisplayName(member);
  const role = roleConfig[member.role] || roleConfig.STAFF;
  const legacy = member.role !== "OWNER" && isLegacyFormMap(member.permissionScopes);

  return (
    <div className="flex items-center justify-between rounded-xl border border-border/40 bg-[#1a1a1e] px-4 py-3 hover:bg-[#1e1e22] transition-colors group">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <Avatar member={member} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-medium truncate">{displayName}</span>
            {member.invitePending && (
              <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[10px]">
                Invited
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground truncate">{member.user.email}</div>
          {(member.orgUnit || member.jobRole) && (
            <div className="mt-1 flex items-center gap-1.5">
              {member.orgUnit && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20 text-[10px]">
                  {member.orgUnit}
                </span>
              )}
              {member.jobRole && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 text-[10px]">
                  {member.jobRole}
                </span>
              )}
            </div>
          )}
          <div className="mt-1 flex items-center gap-2">
            <ScopesSummary scopes={effectiveScopes(member)} />
            {member.maxApprovalTier > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400 border border-purple-500/20 text-[10px]">
                Tier {member.maxApprovalTier}
              </span>
            )}
          </div>
          {legacy && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>Analytics and Operations: No access</span>
              {onGrantLegacy && (
                <Button variant="subtle" size="sm" onClick={() => onGrantLegacy(member)}>
                  Grant Analytics and Operations
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {member.activeTasks !== undefined && member.activeTasks > 0 && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-400 border border-cyan-500/20">
            {member.activeTasks} tasks
          </span>
        )}
        {member.role === "OWNER" ? (
          <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border ${role.color}`}>
            <Crown className="h-3 w-3" />
            Owner
          </span>
        ) : (
          <>
            <select
              className="rounded-lg border border-border/60 bg-[#111113] px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#F97316]/40"
              value={member.role}
              onChange={(e) => onRoleChange(member.id, e.target.value)}
              aria-label="Select role"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{r.charAt(0) + r.slice(1).toLowerCase()}</option>
              ))}
            </select>
            <Button
              variant="subtle"
              size="sm"
              onClick={() => onEditPermissions(member)}
              className="text-muted-foreground hover:text-white opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
              aria-label="Edit permissions"
            >
              <Settings2 className="h-4 w-4" />
            </Button>
            <Button
              variant="subtle"
              size="sm"
              onClick={() => onRemove(member.id, displayName)}
              className="text-red-400 hover:text-red-300 hover:bg-red-900/20 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
              aria-label="Remove team member"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function PermissionEditor({
  member,
  onSave,
  onClose,
}: {
  member: TeamMember;
  onSave: (membershipId: string, scopes: Record<string, string>, tier: number) => void;
  onClose: () => void;
}) {
  const [scopes, setScopes] = useState<Record<string, string>>({ ...effectiveScopes(member) });
  const [tier, setTier] = useState(member.maxApprovalTier);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await onSave(member.id, scopes, tier);
    setSaving(false);
  };

  const displayName = getDisplayName(member);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      className="kf-card p-5 space-y-4 border border-[#F97316]/20"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#F97316]" />
          <span className="text-sm font-semibold">Permissions for {displayName}</span>
        </div>
        <button onClick={onClose} className="text-xs text-muted-foreground hover:text-white transition-colors">
          Cancel
        </button>
      </div>

      <div className="space-y-1">
        <div className="grid grid-cols-[1fr_repeat(4,56px)] gap-1 text-[10px] text-muted-foreground font-medium px-2 pb-1 border-b border-border/30">
          <span>Module</span>
          {PERMISSION_LEVELS.map((level) => {
            const Icon = levelIcon[level];
            return (
              <span key={level} className={`text-center ${levelColor[level]}`}>
                <Icon className="h-3 w-3 mx-auto mb-0.5" />
                {level}
              </span>
            );
          })}
        </div>
        {PERMISSION_MODULES.map((mod) => (
          <div key={mod.key}>
            <div className="grid grid-cols-[1fr_repeat(4,56px)] gap-1 items-center px-2 py-1.5 rounded-lg hover:bg-muted/10 transition-colors">
              <span className="text-xs">{mod.label}</span>
              {PERMISSION_LEVELS.map((level) => (
                <button
                  key={level}
                  onClick={() => setScopes((prev) => ({ ...prev, [mod.key]: level }))}
                  className={`h-7 w-7 mx-auto rounded-md border transition-all ${
                    scopes[mod.key] === level
                      ? `${levelColor[level]} border-current bg-current/10 ring-1 ring-current/30`
                      : "border-border/30 hover:border-border/60"
                  }`}
                  aria-label={`Set ${mod.label} to ${level}`}
                >
                  {scopes[mod.key] === level && (
                    <CheckCircle2 className="h-3.5 w-3.5 mx-auto" />
                  )}
                </button>
              ))}
            </div>
            {mod.key === "crm" && scopes.crm && scopes.crm !== "none" && (
              <div className="ml-4 mb-2 px-3 py-2.5 rounded-lg border border-blue-500/20 bg-blue-500/5 space-y-2 text-[11px]">
                <div className="text-[10px] uppercase tracking-wide text-blue-300/80 font-semibold">CRM ownership rules</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Can view</span>
                    <select
                      value={scopes.crm_view ?? "all"}
                      onChange={(e) => setScopes((p) => ({ ...p, crm_view: e.target.value }))}
                      className="rounded-md border border-border/40 bg-[#111113] px-2 py-1 text-xs"
                    >
                      <option value="all">All contacts</option>
                      <option value="owned">Only their book</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Can edit</span>
                    <select
                      value={scopes.crm_edit ?? (scopes.crm === "admin" ? "any" : scopes.crm === "write" ? "any" : "none")}
                      onChange={(e) => setScopes((p) => ({ ...p, crm_edit: e.target.value }))}
                      className="rounded-md border border-border/40 bg-[#111113] px-2 py-1 text-xs"
                    >
                      <option value="any">Any contact</option>
                      <option value="owned">Only owned/shared</option>
                      <option value="none">Read-only</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Can delete</span>
                    <select
                      value={scopes.crm_delete ?? (scopes.crm === "admin" ? "any" : scopes.crm === "write" ? "owned" : "none")}
                      onChange={(e) => setScopes((p) => ({ ...p, crm_delete: e.target.value }))}
                      className="rounded-md border border-border/40 bg-[#111113] px-2 py-1 text-xs"
                    >
                      <option value="any">Any contact</option>
                      <option value="owned">Only owned</option>
                      <option value="none">Cannot delete</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Reassign owner</span>
                    <select
                      value={scopes.crm_reassign ?? (scopes.crm === "admin" ? "true" : "false")}
                      onChange={(e) => setScopes((p) => ({ ...p, crm_reassign: e.target.value }))}
                      className="rounded-md border border-border/40 bg-[#111113] px-2 py-1 text-xs"
                    >
                      <option value="true">Allowed</option>
                      <option value="false">Not allowed</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 pt-2 border-t border-border/30">
        <div className="flex items-center gap-2 flex-1">
          <Zap className="h-4 w-4 text-purple-400" />
          <span className="text-xs">Max Approval Tier</span>
          <select
            className="rounded-lg border border-border/60 bg-[#111113] px-2.5 py-1.5 text-xs ml-2 focus:outline-none focus:ring-1 focus:ring-purple-400/40"
            value={tier}
            onChange={(e) => setTier(parseInt(e.target.value))}
          >
            {APPROVAL_TIERS.map((t) => (
              <option key={t} value={t}>
                Tier {t} {t === 0 ? "(None)" : t === 4 ? "(All)" : ""}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={handleSave} disabled={saving} size="sm">
          {saving ? "Saving..." : "Save Permissions"}
        </Button>
      </div>
    </motion.div>
  );
}

export function ActivityFeed({
  activities,
  members,
  moduleFilter,
  onModuleFilter,
}: {
  activities: ActivityItem[];
  members: TeamMember[];
  moduleFilter: string;
  onModuleFilter: (m: string) => void;
}) {
  const memberMap = new Map(members.map((m) => [m.userId, m]));
  const modules = [...new Set(activities.map((a) => a.module))];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <Filter className="h-3.5 w-3.5 text-muted-foreground" />
        <button
          onClick={() => onModuleFilter("")}
          className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
            !moduleFilter ? "border-[#F97316]/40 bg-[#F97316]/10 text-[#F97316]" : "border-border/40 text-muted-foreground hover:border-border/60"
          }`}
        >
          All
        </button>
        {modules.map((m) => (
          <button
            key={m}
            onClick={() => onModuleFilter(m)}
            className={`text-xs px-2.5 py-1 rounded-full border transition-colors capitalize ${
              moduleFilter === m ? "border-[#F97316]/40 bg-[#F97316]/10 text-[#F97316]" : "border-border/40 text-muted-foreground hover:border-border/60"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {activities.length === 0 ? (
        <div className="kf-card p-8 text-center">
          <Activity className="h-10 w-10 mx-auto text-muted-foreground/50 mb-3" />
          <h3 className="text-sm font-medium mb-1">No Activity Yet</h3>
          <p className="text-xs text-muted-foreground">Team actions will appear here as your team works.</p>
        </div>
      ) : (
        <div className="space-y-1">
          {activities
            .filter((a) => !moduleFilter || a.module === moduleFilter)
            .map((item) => {
              const member = memberMap.get(item.userId);
              const actorName = member ? getDisplayName(member) : "Unknown";
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/10 transition-colors"
                >
                  <div className="mt-0.5">
                    <Activity className={`h-3.5 w-3.5 ${moduleColor[item.module] || "text-muted-foreground"}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs">
                      <span className="font-medium">{actorName}</span>
                      <span className="text-muted-foreground"> {item.title}</span>
                    </div>
                    {item.detail && (
                      <div className="text-[10px] text-muted-foreground mt-0.5">{item.detail}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded capitalize ${moduleColor[item.module] || "text-muted-foreground"} bg-muted/20`}>
                      {item.module}
                    </span>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {formatTimeAgo(item.createdAt)}
                    </span>
                  </div>
                </motion.div>
              );
            })}
        </div>
      )}
    </div>
  );
}
