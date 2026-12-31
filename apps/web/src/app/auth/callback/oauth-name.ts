/**
 * Derive display (firstName, lastName, fullName) from public profile metadata.
 */
export function deriveDisplayName(meta: Record<string, unknown> | null | undefined): {
  firstName: string;
  lastName: string;
  fullName: string;
} {
  const m = (meta ?? {}) as Record<string, unknown>;
  const given = typeof m.given_name === "string" ? m.given_name.trim() : "";
  const family = typeof m.family_name === "string" ? m.family_name.trim() : "";
  const fullRaw =
    (typeof m.full_name === "string" && m.full_name.trim()) ||
    (typeof m.name === "string" && m.name.trim()) ||
    "";
  const fullName = fullRaw || [given, family].filter(Boolean).join(" ");

  if (given || family) {
    return { firstName: given, lastName: family, fullName };
  }

  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "", fullName };
  if (parts.length === 1) return { firstName: parts[0], lastName: "", fullName };
  return { firstName: parts[0], lastName: parts.slice(1).join(" "), fullName };
}

export const deriveOAuthName = deriveDisplayName;
