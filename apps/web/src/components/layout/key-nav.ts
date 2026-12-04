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

/**
 * KEY-JOURNEY-K (D-402 (7), OQ-N-04): the desktop More menu has no KEY section, KEY or not. On desktop KEY opens from
 * the header button and Ctrl+J; the phone drawer and launcher keep the section (through sectionsForKey).
 */
export function sectionsForDesktopMore(sections: NavSection[]): NavSection[] {
  return sections.filter((section) => section.id !== KEY_NAV_SECTION_ID);
}
