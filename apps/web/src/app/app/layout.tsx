"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
// OWNER-ALERTS-WEB (COR-OAW-2): holds the browser's install prompt whichever page loads first (components/install-app-step.tsx).
import "@/lib/install-prompt";
import { OriginAwareBreadcrumbs } from "@/components/ui/origin-aware-breadcrumbs";
import { NavigationContextProvider } from "@/lib/navigation-context";
import { AiContextProvider } from "@/contexts/ai-context";
import { NotesProvider } from "@/components/keyflow/notes-context";
import { NotesQueryParamTrigger } from "@/components/keyflow/notes-query-param-trigger";
import { GuideProvider } from "@/contexts/guide-context";
import { GenomeProvider } from "@/contexts/genome-context";
import { PlanLimitDialog } from "@/components/ui/upgrade-prompt";

import { RequireAuth } from "@/components/require-auth";
import { KeyAgent } from "@/components/key";
import { KeyChatProvider } from "@/components/key/chat";
import { DesktopSidebar } from "@/components/layout/desktop-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import { MobileDrawer } from "@/components/layout/mobile-drawer";
import { MobileBottomNavV2 } from "@/components/layout/mobile-bottom-nav-v2";
import { RemovedBusinessNotice } from "@/components/layout/removed-business-notice";
import { useAppLayout } from "@/hooks/use-app-layout";
import { useGenomeGate } from "@/hooks/use-genome-gate";
import { useKeyboardShortcuts, useRouteKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { PageTransition } from "@/components/transitions/page-transition";
import { MobileGestureProvider } from "@/components/functional/mobile-gesture-provider";
import { TtsProvider } from "@/components/tts";
import { getCachedBusiness } from "@/lib/workspace";

const KeyflowNotesDrawer = dynamic(
  () => import("@/components/keyflow/keyflow-notes-drawer").then((m) => m.KeyflowNotesDrawer),
  { ssr: false },
);
const CelebrationListener = dynamic(
  () => import("@/components/ui/celebration-listener").then((m) => m.CelebrationListener),
  { ssr: false },
);
const KeyboardShortcutsHelp = dynamic(
  () => import("@/components/functional/keyboard-shortcuts-help").then((m) => m.KeyboardShortcutsHelp),
  { ssr: false },
);
const FounderFlightRecorder = dynamic(
  () => import("@/components/functional/founder-flight-recorder").then((m) => m.FounderFlightRecorder),
  { ssr: false },
);
const KeyFloatingOrbWidget = dynamic(
  () => import("@/components/key/key-floating-orb-widget").then((m) => m.KeyFloatingOrbWidget),
  { ssr: false },
);

function AppLayoutInner({ children }: { children: React.ReactNode }) {
  const layout = useAppLayout();
  const cachedBusiness = getCachedBusiness();
  const businessIndustry = cachedBusiness?.archetype || cachedBusiness?.industry || null;
  const isOnboardingRoute = layout.pathname.startsWith("/app/onboarding");
  const isVoidRoute = layout.pathname === "/app/key/void" || layout.pathname.startsWith("/app/key/void/");
  // GenomeProvider supplies genome data; useGenomeGate gates the app on
  // ONBOARDING completion only. A user who has NOT finished onboarding is
  // redirected there; an incomplete Business Genome is never a redirect — do
  // not re-add !threePillarMet to the gate, which trapped returning users on
  // onboarding. Nor is it a banner over the app (SWP-LAYERS, BUG-041: the
  // GenomeIntegrityBanner covered the header's New menu).
  //
  // No overlay of the shell covers a screen's primary button (the layer table
  // in app/globals.css): KEY has no floating bubble (BUG-004, product audit
  // v1 KEY ruling) and opens only from the header's Ask KEY or Cmd/Ctrl+J.
  const genomeGate = useGenomeGate();
  useKeyboardShortcuts();
  useRouteKeyboardShortcuts();

  if (genomeGate.checking) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[hsl(var(--kf-accent1))] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Checking your Business Genome...</p>
        </div>
      </div>
    );
  }

  return (
    <MobileGestureProvider>
    {/* V1-FU-WEB-SHELL-ROOT-SCROLL (FU-S2-03): the shell root never scrolls; the page scrolls in data-scroll-root
        below. overflow-hidden alone stops the wheel, not a script (scrollIntoView still scrolled it), so where the
        engine has it the root is overflow-clip, which no scroll can move; hidden stays for engines without clip. */}
    <div className="h-dvh bg-background text-foreground overflow-hidden supports-[overflow:clip]:overflow-clip relative">
      {/* Obsidian Void × Sovereign Aurora static atmosphere (zero continuous full-viewport GPU repaint) */}
      <div
        className="absolute inset-0 pointer-events-none overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="hidden dark:block absolute -top-40 right-[-10%] h-[520px] w-[660px] rounded-full opacity-80 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 55% 42%, rgba(20, 184, 166, 0.16) 0%, rgba(13, 148, 136, 0.06) 46%, transparent 74%)",
            transform: "rotate(-16deg)",
          }}
        />
        <div
          className="hidden dark:block absolute -bottom-44 left-[-12%] h-[540px] w-[700px] rounded-full opacity-80 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 70% 46% at 46% 52%, rgba(249, 115, 22, 0.15) 0%, rgba(234, 88, 12, 0.06) 46%, transparent 74%)",
            transform: "rotate(-12deg)",
          }}
        />
      </div>
      <div className="flex h-full relative">
        {!isOnboardingRoute && (
          <DesktopSidebar
            drawerSurface={layout.drawerSurface}
            setDrawerSurface={layout.setDrawerSurface}
            isPrimaryActive={layout.isPrimaryActive}
            visibleHubs={layout.visibleHubs}
            visibleOperateSections={layout.visibleOperateSections}
            visibleBuildSections={layout.visibleBuildSections}
            visibleMoreNav={layout.visibleMoreNav}
            meNav={layout.meNav}
            isSecondaryActive={layout.isSecondaryActive}
            isFeatureLocked={layout.isFeatureLocked}
            connectorAlertCount={layout.connectorAlertCount}
            isAdminUser={layout.isAdminUser}
          />
        )}

        <main role="main" className="flex-1 flex flex-col h-full min-w-0">
          {!isOnboardingRoute && (
            <AppHeader
              setMobileDrawerOpen={layout.setMobileDrawerOpen}
              copilotModule={layout.copilotModule}
              addMenuOpen={layout.addMenuOpen}
              setAddMenuOpen={layout.setAddMenuOpen}
              notifications={layout.notifications}
              unreadCount={layout.unreadCount}
              notifOpen={layout.notifOpen}
              setNotifOpen={layout.setNotifOpen}
              notifRef={layout.notifRef}
              markAllRead={layout.markAllRead}
              displayName={layout.displayName}
              initials={layout.initials}
              avatarUrl={layout.avatarUrl}
              isAdminUser={layout.isAdminUser}
              userMenuOpen={layout.userMenuOpen}
              setUserMenuOpen={layout.setUserMenuOpen}
              userMenuRef={layout.userMenuRef}
              handleLogout={layout.handleLogout}
              signingOut={layout.signingOut}
              moduleLevels={layout.moduleLevels}
            />
          )}
          {/* SWP-REMOVED-MEMBER-NOTICE: a member who lost access to a business is told so, by name, until they dismiss it. */}
          <RemovedBusinessNotice />
          {!isOnboardingRoute && !isVoidRoute && (
            <div className="px-3 md:px-6 pt-1">
              <OriginAwareBreadcrumbs />
            </div>
          )}
          {/* FU-SHELL-BOTTOM-PADDING R2 (review A): below md the bottom navigation is raised by the safe-area inset
              (mobile-bottom-nav-v2.tsx pads by it), so the page's end clears it by the same inset: 7rem plus
              env(safe-area-inset-bottom).
              V1-FU-WEB-SHELL-ROOT-SCROLL (FU-S2-03): the page scrolls here, and this is also the containing block for
              page content (relative): an absolutely positioned element with no positioned parent, such as an sr-only
              line, is laid out and clipped in here, not against the shell, where it grew the shell root's scroll. */}
          <div data-scroll-root="app" className="relative flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 md:p-6 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-6">
            {isVoidRoute ? (
              <div key={layout.pathname} className="absolute inset-0 z-10 flex flex-col overflow-hidden bg-background">
                {children}
              </div>
            ) : (
              <PageTransition>{children}</PageTransition>
            )}
          </div>
        </main>
      </div>

      {!isOnboardingRoute && (
        <MobileDrawer
          mobileDrawerOpen={layout.mobileDrawerOpen}
          setMobileDrawerOpen={layout.setMobileDrawerOpen}
          pathname={layout.pathname}
          displayName={layout.displayName}
          initials={layout.initials}
          avatarUrl={layout.avatarUrl}
          visibleOperateSections={layout.visibleOperateSections}
          visibleBuildSections={layout.visibleBuildSections}
          visibleMoreNav={layout.visibleMoreNav}
          meNav={layout.meNav}
          isSecondaryActive={layout.isSecondaryActive}
          isFeatureLocked={layout.isFeatureLocked}
          connectorAlertCount={layout.connectorAlertCount}
          isAdminUser={layout.isAdminUser}
          handleLogout={layout.handleLogout}
          signingOut={layout.signingOut}
        />
      )}

      {!isOnboardingRoute && !isVoidRoute && (
        <MobileBottomNavV2
          pathname={layout.pathname}
          mobileDrawerOpen={layout.mobileDrawerOpen}
          setMobileDrawerOpen={layout.setMobileDrawerOpen}
          notifOpen={layout.notifOpen}
          setNotifOpen={layout.setNotifOpen}
          unreadCount={layout.unreadCount}
          addMenuOpen={layout.addMenuOpen}
          setAddMenuOpen={layout.setAddMenuOpen}
          bottomBarHubs={layout.bottomBarHubs}
          businessIndustry={businessIndustry}
          visibleOperateSections={layout.visibleOperateSections}
          visibleBuildSections={layout.visibleBuildSections}
          visibleMoreNav={layout.visibleMoreNav}
        />
      )}

      <PlanLimitDialog planLimit={layout.planLimitHit} onClose={layout.clearPlanLimit} />
      {!isOnboardingRoute && <KeyAgent currentModule={layout.copilotModule} />}
      {!isOnboardingRoute && !isVoidRoute && <KeyFloatingOrbWidget />}
      <KeyboardShortcutsHelp />
      <FounderFlightRecorder />
      <CelebrationListener />

    </div>
    </MobileGestureProvider>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <Suspense fallback={null}>
        <NavigationContextProvider>
          <AiContextProvider>
            <NotesProvider>
              <GuideProvider>
                <NotesQueryParamTrigger />
                <TtsProvider>
                  <KeyChatProvider>
                    <GenomeProvider>
                      <AppLayoutInner>{children}</AppLayoutInner>
                    </GenomeProvider>
                  </KeyChatProvider>
                </TtsProvider>
                <KeyflowNotesDrawer />
              </GuideProvider>
            </NotesProvider>
          </AiContextProvider>
        </NavigationContextProvider>
      </Suspense>
    </RequireAuth>
  );
}
