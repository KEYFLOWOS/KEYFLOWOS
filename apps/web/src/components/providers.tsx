"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeColorsProvider } from "@/lib/theme-context";
import { PWAInstallPrompt } from "@/components/pwa-install-prompt";
import { UiPresentationBridge } from "@/components/ui-presentation-bridge";
import { useSuppressTurbopackHmrFactoryError } from "@/components/dev-hmr-error-suppressor";
import { ComposeProvider } from "@/components/email/compose-context";
import { KeyOmnipresentCoBuilder } from "@/components/founder-cobuild/key-omnipresent-cobuilder";

export function Providers({ children, nonce }: { children: ReactNode; nonce?: string }) {
  // Dev-only: suppress the recurring Turbopack jsx-dev-runtime HMR
  // factory-drop overlay error. The page renders correctly; only the
  // overlay is showing a stale internal-state warning. Real errors
  // pass through untouched. See dev-hmr-error-suppressor.ts for the
  // full root-cause / context. This is a no-op in production.
  useSuppressTurbopackHmrFactoryError();

  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider nonce={nonce}>
        <ThemeColorsProvider>
          <PWAInstallPrompt />
          <UiPresentationBridge />
          <Toaster
            theme="system"
            position="top-right"
            // The toast layer of app/globals.css's table (SWP-LAYERS): over every
            // sheet, drawer, dialog and KEY's drawer, so feedback is always seen.
            style={{ zIndex: "var(--kf-z-toast)" }}
            toastOptions={{
              style: {
                background: "hsl(var(--kf-popover) / 0.96)",
                backdropFilter: "blur(12px)",
                border: "1px solid hsl(var(--kf-border))",
                color: "hsl(var(--kf-popover-foreground))",
              },
            }}
            closeButton
            richColors
          />
          <ComposeProvider>
            {children}
            <KeyOmnipresentCoBuilder />
          </ComposeProvider>
        </ThemeColorsProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

