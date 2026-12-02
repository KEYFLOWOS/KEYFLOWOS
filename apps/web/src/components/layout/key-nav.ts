import type { NavSection } from "@/lib/nav-config";

/** The More-menu section holding KEY's own screens (nav-config buildSections). */
export const KEY_NAV_SECTION_ID = "key";

/**
 * V1-KEY-OFF-NAV (D-368): the nav offers KEY's section only when KEY may render, which is useKeyEnabled's rule (fail
 * closed: only once GET /identity/me answered keyDisabled: false). Under KEY_DISABLED, and while that answer is
 * unknown or failed, no KEY door renders (the key-disabled journey variant: "no button or link naming KEY").
 */
export function sectionsForKey(sections: NavSection[], keyEnabled: boolean): NavSection[] {
  return keyEnabled ? sections : sections.filter((section) => section.id !== KEY_NAV_SECTION_ID);
}
