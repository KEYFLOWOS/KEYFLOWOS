"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useNavigationContext } from "@/lib/navigation-context";
import { useThemeColors } from "@/lib/theme-context";
import { usePlanLimitHandler } from "./use-plan";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import {
  clearStoredBusinessId,
  dismissSessionToasts,
  getStoredBusinessId,
  getStoredToken,
  refreshAccessToken,
  getCachedUser,
  getUserDisplayName,
  getUserInitials,
  refreshWorkspace,
  getCachedBusiness,
  canOpenOwnerConsole,
  BUSINESS_CHANGED_EVENT,
  ADMIN_SESSION_KEYS,
} from "@/lib/workspace";
import { apiGet, apiPatch, apiPostOnce, getAuthHeaders } from "@/lib/api";
import { tokenSubject } from "@/lib/token-subject";
import { releaseDevicePushOnSignOut } from "@/hooks/use-push-notifications";
// The nav's reader of what the business sells (BIZ-SETTINGS-WEB). Not the settings page's hook of the same name
// (app/app/settings/business/use-business-settings.ts).
import { BUSINESS_SETTINGS_FRESH_MS, actingMemberNow, useBusinessSettings } from "@/lib/business-settings";
import { featureFlags as dormantFeatureFlags } from "@/lib/feature-flags";
import { useLegacyModules } from "@/lib/api/legacy-modules";
import type { AppNotification } from "@/lib/notifications";
import type { ResolvedFeatureFlag } from "@/lib/nav-config";
import {
  moreNav,
  meNavFor,
  isNavItemActive,
  isHubActive,
  hubsFor,
  bottomBarFor,
  menuSectionsFor,
  memberModuleLevelsOf,
  type HubNavItem,
  type ModuleLevels,
  type NavItem,
  type NavSection,
  type DrawerSurface,
} from "@/lib/nav-config";
import type { CopilotModule } from "@/components/key/chat";

export interface AppLayoutState {
  pathname: string;
  copilotModule: CopilotModule;

  drawerSurface: DrawerSurface;
  setDrawerSurface: React.Dispatch<React.SetStateAction<DrawerSurface>>;

  notifications: AppNotification[];
  unreadCount: number;
  notifOpen: boolean;
  setNotifOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notifRef: React.RefObject<HTMLDivElement | null>;
  markAllRead: () => Promise<void>;

  connectorAlertCount: number;

  displayName: string;
  initials: string;
  avatarUrl: string | null;
  isAdminUser: boolean;

  featureFlags: Record<string, ResolvedFeatureFlag>;
  isFeatureLocked: (item: NavItem) => boolean;
  isItemHiddenByDormantFlag: (item: NavItem) => boolean;

  /** The hubs this member is shown, for what the business sells (NAV-A1). */
  visibleHubs: HubNavItem[];
  /** The phone's two hub slots between Today, New and More. */
  bottomBarHubs: HubNavItem[];
  /** More's hub sections (each hub's screens), then everything else, as this member may open them. */
  visibleOperateSections: NavSection[];
  visibleBuildSections: NavSection[];
  visibleMoreNav: NavItem[];
  meNav: NavItem[];
  /**
   * The member's level per module in the selected business, as GET my-access answered (null: unknown). Handed to the
   * header's New menu (WEDGE-WA-INBOUND-CAPTURE review COR-4), so opening it never asks again.
   */
  moduleLevels: ModuleLevels;

  isSecondaryActive: (item: NavItem) => boolean;
  isPrimaryActive: (hub: HubNavItem) => boolean;

  addMenuOpen: boolean;
  setAddMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;

  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;

  userMenuOpen: boolean;
  setUserMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  userMenuRef: React.RefObject<HTMLDivElement | null>;

  planLimitHit: ReturnType<typeof usePlanLimitHandler>["planLimitHit"];
  clearPlanLimit: () => void;

  handleLogout: () => void;
  /** P241 R3: a sign-out is under way (the push release and the logout); its controls say so and are disabled. */
  signingOut: boolean;
}

/** P241 R3: how long sign-out waits on the server's logout before it clears the session anyway. */
export const SIGN_OUT_LOGOUT_TIMEOUT_MS = 5_000;

/** The stored admin token (kf_admin_token, written by /admin/login on its own), or null. */
function storedAdminToken(): string | null {
  return typeof window === "undefined" ? null : window.localStorage.getItem(ADMIN_SESSION_KEYS[0]);
}

/** One refresh of the stored session (refreshAccessToken), given up as failed once `ms` has passed. */
async function refreshWithin(ms: number): Promise<boolean> {
  if (ms <= 0) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), ms); });
  try {
    return await Promise.race([refreshAccessToken().catch(() => false), late]);
  } finally {
    clearTimeout(timer);
  }
}

export function useAppLayout(): AppLayoutState {
  const pathname = usePathname();
  const router = useRouter();
  useNavigationContext();

  const copilotModule = useMemo((): CopilotModule => {
    if (pathname === "/app") return "cockpit";
    if (pathname.startsWith("/app/crm") || pathname.startsWith("/app/network")) return "crm";
    if (pathname.startsWith("/app/commerce") || pathname.startsWith("/app/money")) return "revenue";
    if (pathname.startsWith("/app/payments")) return "revenue";
    if (pathname.startsWith("/app/bookings") || pathname.startsWith("/app/schedule")) return "calendar";
    if (pathname.startsWith("/app/social") || pathname.startsWith("/app/marketing") || pathname.startsWith("/app/communicate")) return "content";
    if (pathname.startsWith("/app/projects") || pathname.startsWith("/app/work")) return "projects";
    if (pathname.startsWith("/app/expenses")) return "expenses";
    if (pathname.startsWith("/app/automations")) return "flows";
    if (pathname.startsWith("/app/settings")) return "settings";
    if (pathname.startsWith("/app/store")) return "store";
    if (pathname.startsWith("/app/profile")) return "profile";
    if (pathname.startsWith("/app/structure")) return "flows";
    return "cockpit";
  }, [pathname]);

  // The rail follows the search params as they change, not only on a pathname
  // change (W9-WEB-COMMERCE-NAV): a nav door that changes only ?tab or ?view
  // (Money > Quotes clicked from Money > Sales on /app/commerce) left the rail
  // lit for the tab read on the last pathname change.
  const searchParams = useSearchParams();

  const [drawerSurface, setDrawerSurface] = useState<DrawerSurface>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setDrawerSurface(null);
    setMobileDrawerOpen(false);
  }

  const isSecondaryActive = useCallback(
    (item: NavItem) => isNavItemActive(item, pathname, searchParams),
    [pathname, searchParams],
  );

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const { setAccent1, setAccent2 } = useThemeColors();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [connectorAlertCount, setConnectorAlertCount] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);
  const [displayName, setDisplayName] = useState("");
  const [initials, setInitials] = useState("KF");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [, setOnboardingChecked] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [, setUserEmail] = useState<string | null>(null);
  const [featureFlags, setFeatureFlags] = useState<Record<string, ResolvedFeatureFlag>>({});

  const isFeatureLocked = useCallback(
    (item: NavItem) => {
      if (!item.featureKey) return false;
      const flag = featureFlags[item.featureKey];
      if (!flag) return false;
      return flag.comingSoon && !flag.bypass;
    },
    [featureFlags],
  );

  // NAV-A1 (D-150, D-179): the hubs follow what the business sells and what this member may open.
  const businessSettings = useBusinessSettings();
  // Known only once the business's settings are ready (review COR-2; FU-NAV-A1-CODEX-224): idle (the hydration
  // render, before the stored business is read, or no business stored), loading and failed all hold the defaults,
  // not what the business sells, so no sells-dependent hub shows from them and no wrong bar flashes or stays.
  const sells = businessSettings.status === "ready" ? businessSettings.sells : null;
  const advancedCrmOn = businessSettings.status === "ready" && businessSettings.advancedCrm;
  const moduleLevels = useMemberModuleLevels();

  // Only query per-business legacy modules when at least one dormant flag is off (production defaults).
  const anyDormantFlagOff = useMemo(
    () => Object.values(dormantFeatureFlags).some((enabled) => !enabled),
    [],
  );
  const legacyModules = useLegacyModules(anyDormantFlagOff);

  const isItemHiddenByDormantFlag = useCallback((item: NavItem) => {
    if (!item.dormantFlag) return false;
    if (dormantFeatureFlags[item.dormantFlag]) return false;
    if (item.hiddenModule === "advanced_crm" && advancedCrmOn) return false;
    if (item.hiddenModule && legacyModules.known && legacyModules.modules.includes(item.hiddenModule)) {
      return false;
    }
    return true;
  }, [advancedCrmOn, legacyModules.known, legacyModules.modules]);

  const visibleHubs = useMemo(() => hubsFor(sells, moduleLevels), [sells, moduleLevels]);
  const bottomBarHubs = useMemo(() => bottomBarFor(sells, moduleLevels), [sells, moduleLevels]);
  // FU-ME-NOTIFICATIONS-SCOPE (D-276): the Me menu offers Notifications only to settings readers.
  const meNav = useMemo(() => meNavFor(moduleLevels), [moduleLevels]);

  const { visibleOperateSections, visibleBuildSections } = useMemo(() => {
    const { hubSections, moreSections } = menuSectionsFor(sells, moduleLevels);
    const undormant = (sections: NavSection[]) =>
      sections
        .map((section) => ({ ...section, items: section.items.filter((i) => !isItemHiddenByDormantFlag(i)) }))
        .filter((s) => s.items.length > 0);
    return { visibleOperateSections: undormant(hubSections), visibleBuildSections: undormant(moreSections) };
  }, [sells, moduleLevels, isItemHiddenByDormantFlag]);

  const visibleMoreNav = useMemo(
    () => moreNav.filter((i) => !isItemHiddenByDormantFlag(i)),
    [isItemHiddenByDormantFlag],
  );

  const { planLimitHit, clearPlanLimit } = usePlanLimitHandler();

  useEffect(() => {
    if (pathname) {
      try {
        const segments = pathname.split("/").filter(Boolean);
        const last = segments[segments.length - 1];
        const isUuid = /^[0-9a-f-]{20,}$/i.test(last || "");
        const labelSegment = isUuid && segments.length > 1 ? segments[segments.length - 2] : last;
        const labelMap: Record<string, string> = {
          app: "KEYFLOW",
          crm: "Customers", pipeline: "Customers", people: "Customers", network: "Customers",
          commerce: "Sales", money: "Money",
          bookings: "Schedule", schedule: "Schedule",
          marketing: "Communicate", communicate: "Communicate",
          expenses: "Money",
          projects: "Work", work: "Work",
          documents: "Documents",
          automations: "Automate", "build": "Build",
          reports: "Intelligence", intelligence: "Intelligence",
          store: "Your page", settings: "Settings",
          learn: "Learn",
          community: "Community", marketplace: "Marketplace",
          "command-center": "Today",
          "control-tower": "Today",
          "keyflow-command": "Today",
          structure: "Operations",
          inbox: "Inbox",
          calendar: "Schedule",
          presence: "Presence",
          connect: "Connect",
        };
        const label = labelMap[labelSegment || ""] || (labelSegment ? labelSegment.charAt(0).toUpperCase() + labelSegment.slice(1) : "");
        if (label) {
          const key = "kf-command-recent";
          const raw = localStorage.getItem(key);
          const items: { label: string; href: string; timestamp: number }[] = raw ? JSON.parse(raw) : [];
          const filtered = items.filter((r) => r.href !== pathname);
          filtered.unshift({ label, href: pathname, timestamp: Date.now() });
          localStorage.setItem(key, JSON.stringify(filtered.slice(0, 5)));
        }
      } catch (__nfErr) { console.warn(`[use-app-layout] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    }
  }, [pathname]);

  // Header identity from the cached user. Network-free, so it still follows
  // every navigation as it did when the whole init ran per pathname: a profile
  // edit (setCachedUser) reaches the header on the next click, not only after
  // a reload.
  const applyCachedUser = useCallback(() => {
    const user = getCachedUser();
    if (!user) return;
    setDisplayName(getUserDisplayName());
    setInitials(getUserInitials());
    setAvatarUrl(user.avatarUrl ?? null);
    // The Owner Console link (D-290): only where the admin shell would open (canOpenOwnerConsole, the admin layout's
    // own guard). A normally signed-in SUPER_ADMIN without the separate admin sign-in is never offered a link that
    // ends at /admin/login.
    setIsAdminUser(canOpenOwnerConsole());
    setUserEmail(user.email ?? null);
  }, []);

  useEffect(() => {
    let canceled = false;
    void Promise.resolve().then(() => {
      if (!canceled) applyCachedUser();
    });
    return () => {
      canceled = true;
    };
  }, [pathname, applyCachedUser]);

  useEffect(() => {
    let canceled = false;
    const init = async () => {
      try {
        await refreshWorkspace();
        if (canceled) return;
        void getCachedBusiness();
        applyCachedUser();

        const businessId = getStoredBusinessId();
        if (businessId) {
          const res = await apiGet(`/identity/businesses/${businessId}`);
          if (canceled) return;
          if (res.data) {
            const data = res.data as { primaryColor?: string; secondaryColor?: string; onboardingComplete?: boolean };
            if (data.primaryColor) setAccent1(data.primaryColor);
            if (data.secondaryColor) setAccent2(data.secondaryColor);
            void data.onboardingComplete;
          }
        }
        const flagsRes = await apiGet<{ flags: ResolvedFeatureFlag[] }>(`/api/feature-flags`);
        if (canceled) return;
        if (flagsRes.data?.flags) {
          const map: Record<string, ResolvedFeatureFlag> = {};
          for (const f of flagsRes.data.flags) map[f.key] = f;
          setFeatureFlags(map);
        }
      } finally {
        if (!canceled) setOnboardingChecked(true);
      }
    };
    init();
    // Once per mount, not per pathname: re-resolving on every navigation is
    // what used to put a chosen business back to the bootstrap default (M03).
    // A deliberate switch (selectBusiness) announces itself instead.
    const onBusinessChanged = () => {
      void init();
    };
    window.addEventListener(BUSINESS_CHANGED_EVENT, onBusinessChanged);
    return () => {
      canceled = true;
      window.removeEventListener(BUSINESS_CHANGED_EVENT, onBusinessChanged);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The business the notifications on screen belong to. markAllRead acts on
  // this one, never on whatever is stored by the time the click lands.
  const notificationsBusinessRef = useRef<string | null>(null);

  useEffect(() => {
    let canceled = false;

    const loadNotifications = async () => {
      const businessId = getStoredBusinessId();
      if (!businessId) return;
      const [listRes, countRes] = await Promise.all([
        apiGet(`/notifications/businesses/${businessId}?unreadOnly=false`),
        apiGet(`/notifications/businesses/${businessId}/unread-count`),
      ]);
      // Switched while this was in flight: these rows belong to the previous business.
      if (canceled || getStoredBusinessId() !== businessId) return;
      if (listRes.data) setNotifications(listRes.data as AppNotification[]);
      if (countRes.data) setUnreadCount((countRes.data as { count?: number }).count ?? 0);
      notificationsBusinessRef.current = businessId;
    };

    const loadConnectorAlerts = async () => {
      const businessId = getStoredBusinessId();
      if (!businessId) return;
      const res = await apiGet(`/connectors/businesses/${businessId}/needs-attention`);
      if (canceled || getStoredBusinessId() !== businessId) return;
      if (res.data) {
        setConnectorAlertCount((res.data as { count?: number }).count ?? 0);
      }
    };

    void loadNotifications();
    void loadConnectorAlerts();
    const interval = setInterval(() => {
      if (document.hidden) return; // skip background-tab work
      void loadNotifications();
      void loadConnectorAlerts();
    }, 30000);
    // A switch: what is on screen describes the previous business, so drop it
    // at once, then load the new business's once its resolution has landed.
    const onBusinessChanged = () => {
      notificationsBusinessRef.current = null;
      setNotifications([]);
      setUnreadCount(0);
      setConnectorAlertCount(0);
      void refreshWorkspace()
        .catch(() => null)
        .then(() => {
          if (canceled) return;
          void loadNotifications();
          void loadConnectorAlerts();
        });
    };
    window.addEventListener(BUSINESS_CHANGED_EVENT, onBusinessChanged);
    return () => {
      canceled = true;
      clearInterval(interval);
      window.removeEventListener(BUSINESS_CHANGED_EVENT, onBusinessChanged);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    if (notifOpen || userMenuOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [notifOpen, userMenuOpen]);

  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [mobileDrawerOpen]);

  const markAllRead = useCallback(async () => {
    // The business whose notifications are displayed, and only while it is
    // still the selected one: one tenant's list is never marked read on another.
    const businessId = notificationsBusinessRef.current;
    if (!businessId || businessId !== getStoredBusinessId()) return;
    await apiPatch(`/notifications/businesses/${businessId}/read-all`, {});
    if (notificationsBusinessRef.current !== businessId) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }, []);

  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  const handleLogout = useCallback(async () => {
    // P241 R3 (review A, NIT 4): one sign-out at a time; a second press while one is under way does nothing.
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    try {
      // FU-UNDO-TOAST-SIGNOUT (D-283): the member chose to leave, so the session's toasts (a pending Undo among them) go
      // now, not once the server answers; clearStoredBusinessId below dismisses any raised meanwhile.
      dismissSessionToasts();
      // P241 R3/R4 (security, shared device): the session signing out is the one stored now: its bearer and its member
      // (the access token's sub). Sign-out waits on the push release, then on the logout, and the stored session can
      // change meanwhile: this member's own token refreshed (the same member), or another member signed in (another tab).
      // R5 (review MINOR 1, ruling): a member's sign-out is sent with the member token (kf_token) only, never with an
      // admin token (getAuthHeaders() prefers kf_admin_token, which /admin/login writes on its own): an admin's bearer
      // revokes the admin, on every device, and not this member. With no member token, as before (getAuthHeaders()).
      const startedWith = getStoredToken();
      const signingOutBearer = startedWith ? `Bearer ${startedWith}` : getAuthHeaders().Authorization;
      const member = tokenSubject(startedWith);
      // R5: the admin session there when sign-out began. One that is there at the end and was not then is someone
      // else's (an admin who signed in meanwhile): the device clear leaves it.
      const adminAtStart = storedAdminToken();
      /** Whether the stored session is still the signing-out member's (or none is stored any more). */
      const stillThisMember = () => {
        const now = getStoredToken();
        if (now === null) return true;
        // R4 (ruling): by the member, not the token string, so a refresh of their own token is still them. A token that
        // names no member (an opaque one) is theirs only if it is the very token sign-out began with.
        return member !== null ? tokenSubject(now) === member : now === startedWith;
      };
      // FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT (D-319 Q44): the device's push goes with the session, asked while the session is
      // still valid. Bounded and never throws, so sign-out never waits on it for long; null (nothing to release) is not
      // awaited, so such a sign-out goes on in the same tick.
      const pushReleased = releaseDevicePushOnSignOut(getStoredBusinessId());
      if (pushReleased) await pushReleased;
      if (signingOutBearer) {
        // R4 (F3, ruling): the logout is always sent, for this member only: with their current bearer if the stored
        // session is still theirs (their own token may have been refreshed), else with the bearer sign-out began with.
        // Once (apiPostOnce: no refresh, no retry, no kf:unauthorized; a 401 is a plain failure) and bounded, so an
        // unreachable API never traps the member.
        const current = getStoredToken();
        const bearer = stillThisMember() && current ? `Bearer ${current}` : signingOutBearer;
        const aborter = new AbortController();
        const deadline = Date.now() + SIGN_OUT_LOGOUT_TIMEOUT_MS;
        const timer = setTimeout(() => aborter.abort(), SIGN_OUT_LOGOUT_TIMEOUT_MS);
        try {
          const sent = await apiPostOnce({ path: "/identity/logout", body: {}, authorization: bearer, signal: aborter.signal });
          // R7 (sweep S1 review, MAJOR): a member whose access token simply expired (a tab hidden for an hour) got a 401
          // and signed out locally only: the server kept their sessions and push rows. As on main, the logout is sent
          // again after one refresh, but only while the stored session is still this member's, within the same bound,
          // and with the refreshed token (the refresh writes only for the same member, P240).
          // Only for a session whose member the access token names (a JWT's sub): an opaque token refreshed to another
          // is not provably this member's, and would leave the refreshed session on the device after sign-out.
          if (sent.status === 401 && member !== null && getStoredToken() !== null && stillThisMember() && !aborter.signal.aborted) {
            const refreshed = await refreshWithin(deadline - Date.now());
            const now = getStoredToken();
            if (refreshed && now && stillThisMember() && !aborter.signal.aborted) {
              await apiPostOnce({ path: "/identity/logout", body: {}, authorization: `Bearer ${now}`, signal: aborter.signal });
            }
          }
        } finally {
          clearTimeout(timer);
        }
      }
      // R4 (F2): checked again once the logout has answered: a member who signed in meanwhile is not this sign-out's
      // to clear. Otherwise the device is cleared, whatever the server said (a device with no session too: its
      // contacts cache and the rest go).
      if (stillThisMember()) {
        const adminNow = storedAdminToken();
        clearStoredBusinessId({ keepAdminSession: adminNow !== null && adminNow !== adminAtStart });
        // R7 (review NIT): toasts raised during the wait go too; clearStoredBusinessId dismisses them only on the path
        // that also clears the admin session, so they are dismissed here on both.
        dismissSessionToasts();
      }
      router.push("/auth/login");
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }, [router]);

  useOverlayLayer(notifOpen, notifRef, () => setNotifOpen(false));
  useOverlayLayer(userMenuOpen, userMenuRef, () => setUserMenuOpen(false));

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setAddMenuOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const isPrimaryActive = useCallback((hub: HubNavItem) => isHubActive(hub, pathname), [pathname]);

  return {
    pathname,
    copilotModule,
    drawerSurface,
    setDrawerSurface,
    notifications,
    unreadCount,
    notifOpen,
    setNotifOpen,
    notifRef,
    markAllRead,
    connectorAlertCount,
    displayName,
    initials,
    avatarUrl,
    isAdminUser,
    featureFlags,
    isFeatureLocked,
    isItemHiddenByDormantFlag,
    visibleHubs,
    bottomBarHubs,
    visibleOperateSections,
    visibleBuildSections,
    visibleMoreNav,
    meNav,
    moduleLevels,
    isSecondaryActive,
    isPrimaryActive,
    addMenuOpen,
    setAddMenuOpen,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    userMenuOpen,
    setUserMenuOpen,
    userMenuRef,
    planLimitHit,
    clearPlanLimit,
    handleLogout,
    signingOut,
  };
}

/* ───────────────────────── the member's module levels (NAV-A1) ───────────────────────── */

/** The selected business and the member acting, as one key: either changing is another answer to wait for. */
function subscribeToSelection(onChange: () => void) {
  let eventName = "kf_business_changed";
  try {
    eventName = BUSINESS_CHANGED_EVENT;
  } catch {
    // Partial test mocks of @/lib/workspace may omit BUSINESS_CHANGED_EVENT.
  }
  window.addEventListener(eventName, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(eventName, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const selectionKey = () => {
  const businessId = getStoredBusinessId();
  if (!businessId) return null;
  let member: string;
  try {
    member = actingMemberNow();
  } catch {
    return null;
  }
  return `${member}\n${businessId}`;
};

const NO_SELECTION_ON_SERVER = () => null;

/**
 * NAV-A1 (D-150, D-179; journey J5): the signed-in member's level on each module of the selected business, as the
 * server reads it (GET identity/businesses/:b/my-access), for the nav to offer only the hubs they may open. Null
 * (unknown) until this business's answer lands, and when the read fails: unknown hides nothing (WOS-R1), and the
 * server still refuses. An answer belongs to the member and the business it was asked for (review SEC-1): it is
 * applied only while both are still the ones selected, and a switch (selectBusiness, another tab's sign-in or
 * selection, refreshWorkspace's correction picked up on the next render) reads again. The tab looked at again reads
 * again too, so an owner's change to this member's scopes reaches their menu without a reload (SEC-2, COR-7).
 */
export function useMemberModuleLevels(): ModuleLevels {
  const key = useSyncExternalStore(subscribeToSelection, selectionKey, NO_SELECTION_ON_SERVER);
  const [answered, setAnswered] = useState<{ key: string; levels: ModuleLevels; at: number } | null>(null);
  const [lookedAgain, setLookedAgain] = useState(0);
  const answeredRef = useRef(answered);
  useEffect(() => {
    answeredRef.current = answered;
  }, [answered]);

  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "hidden") return;
      // Levels read within the freshness window: nothing to ask (review R2-COR-2). Only an answer with levels is
      // fresh, as only a ready entry is in business-settings: a failed read is asked again on the next look (round 3).
      // A clock stepped back past the answer counts it stale, never fresh for ever (round 4). A return to the tab fires
      // visibilitychange and focus together; lib/api joins the identical reads in flight into one request.
      const last = answeredRef.current;
      const age = last ? Date.now() - last.at : -1;
      if (last && last.levels !== null && age >= 0 && age < BUSINESS_SETTINGS_FRESH_MS) return;
      setLookedAgain((n) => n + 1);
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  useEffect(() => {
    if (!key) return;
    const businessId = key.slice(key.indexOf("\n") + 1);
    let disposed = false;
    void apiGet(`/identity/businesses/${encodeURIComponent(businessId)}/my-access`)
      .then((res) => (res.error ? null : memberModuleLevelsOf(res.data)))
      .catch(() => null)
      .then((levels) => {
        // A later read (another look, another member or business) is already on its way: this one is not current.
        if (disposed) return;
        // A failed re-read says nothing new about this member: what is known for the same member and business stays
        // (review R2-COR-1). Unknown only for a selection never answered.
        setAnswered((prev) => (levels === null && prev?.key === key && prev.levels !== null ? prev : { key, levels, at: Date.now() }));
      });
    return () => {
      disposed = true;
    };
  }, [key, lookedAgain]);

  return answered !== null && answered.key === key ? answered.levels : null;
}
