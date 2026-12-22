"use client";

import { useEffect, useCallback, useLayoutEffect, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { NAV_ROUTE_LABELS } from "@/lib/semantic-routes";
import { closeTopmostLayer, isComposingKey } from "@/components/ui/overlay-stack";

interface ShortcutConfig {
  key: string;
  modifier?: "ctrl" | "meta" | "alt" | "shift";
  global?: boolean;
  handler: () => void;
  description: string;
  category: string;
  /**
   * Listed here (for the shortcuts help) but answered by another component, which owns the key: this hook leaves
   * the keypress alone, so the key has one owner however many screens call useKeyboardShortcuts.
   */
  ownedBy?: "KeyAgent";
}

// Legacy format used by some pages (bookings, etc.)
interface LegacyShortcutItem {
  key: string;
  action: () => void;
  description: string;
}

interface LegacyShortcutGroup {
  groupName: string;
  shortcuts: LegacyShortcutItem[];
}

// Backward compatibility export
export type ShortcutGroup = LegacyShortcutGroup;

const SHORTCUTS: ShortcutConfig[] = [
  {
    key: "k",
    modifier: "meta",
    global: true,
    // KeyAgent (components/key/key-agent.tsx) owns Cmd/Ctrl+K: it opens and closes the palette. When this hook
    // answered it too (by sending kf:open-key, which opens the palette), one keypress opened the palette and KeyAgent's
    // toggle shut it again whenever this hook's listener ran first: in the app it does, as KeyAgent mounts after the
    // Business Genome check (journey C4, FU-C4-CMDK-SEARCH).
    ownedBy: "KeyAgent",
    handler: () => window.dispatchEvent(new CustomEvent("kf:open-key", { detail: { mode: "palette" } })),
    description: "Open command palette",
    category: "Navigation",
  },
  {
    key: "K",
    modifier: "shift",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:open-module-launcher")),
    description: "Open module launcher",
    category: "Navigation",
  },
  {
    key: "j",
    modifier: "meta",
    global: true,
    // KeyAgent owns Cmd/Ctrl+J too (it opens and closes KEY's drawer), for the reason given for Cmd/Ctrl+K above: this
    // hook's kf:open-key opened the drawer and KeyAgent's toggle shut it again in the same keypress
    // (FU-KEY-CTRLJ-OWNERS).
    ownedBy: "KeyAgent",
    handler: () => window.dispatchEvent(new CustomEvent("kf:open-key", { detail: { mode: "chat" } })),
    description: "Talk to KEY",
    category: "Navigation",
  },
  {
    key: "n",
    modifier: "meta",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:new-entity")),
    description: "Create new item",
    category: "Actions",
  },
  {
    key: "h",
    modifier: "meta",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:go-home")),
    description: `Go to ${NAV_ROUTE_LABELS["/app/command-center"]}`, // D-09 label, see semantic-routes.ts
    category: "Navigation",
  },
  {
    key: "1",
    modifier: "meta",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:nav-mode", { detail: { mode: "startup" } })),
    description: "Switch to Startup mode",
    category: "Mode",
  },
  {
    key: "2",
    modifier: "meta",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:nav-mode", { detail: { mode: "growth" } })),
    description: "Switch to Growth mode",
    category: "Mode",
  },
  {
    key: "3",
    modifier: "meta",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:nav-mode", { detail: { mode: "enterprise" } })),
    description: "Switch to Enterprise mode",
    category: "Mode",
  },
  {
    key: "Escape",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:escape")),
    description: "Close overlays / go back",
    category: "Navigation",
  },
  {
    key: "?",
    modifier: "shift",
    global: true,
    handler: () => window.dispatchEvent(new CustomEvent("kf:show-shortcuts")),
    description: "Show keyboard shortcuts",
    category: "Help",
  },
];

export function useKeyboardShortcuts(legacyGroups?: LegacyShortcutGroup[], _enabled?: boolean) {
  const _router = useRouter();
  const _pathname = usePathname();
  const lastNavTime = useRef(0);
  // P263 R8 (A5): the page's own shortcuts are read when a key is pressed, so they are the ones it passed last (a page
  // passing an inline array that reads its state never has an earlier render's action run), and the listener is not
  // added again on every render.
  const legacyRef = useRef(legacyGroups);
  useLayoutEffect(() => {
    legacyRef.current = legacyGroups;
  });

  const isInputFocused = useCallback(() => {
    const active = document.activeElement;
    if (!active) return false;
    return (
      active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.getAttribute("contenteditable") === "true"
    );
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // P263 R7-4: an Escape that a layer took is that layer's, not the app's "go back" shortcut. The overlay stack
      // (components/ui/overlay-stack) marks every Escape it gives to an open layer handled, and that mark is what is
      // read here: by the time this window listener runs, React may already have removed the layer that closed.
      if (e.key === "Escape" && e.defaultPrevented) return;
      // P263 R8 (A2, F1): a key that is part of an IME composition (an Escape that ends one, say) is the composition's
      if (isComposingKey(e)) return;
      // Don't trigger shortcuts when typing in inputs (unless global)
      if (isInputFocused() && !e.metaKey && !e.ctrlKey) return;

      const modifier = e.metaKey || e.ctrlKey
        ? "meta"
        : e.altKey
        ? "alt"
        : e.shiftKey
        ? "shift"
        : undefined;

      const key = e.key.toLowerCase();

      // Check ownedBy global shortcuts first (e.g. KeyAgent owns Cmd/Ctrl+K and Cmd/Ctrl+J)
      for (const shortcut of SHORTCUTS) {
        if (!shortcut.ownedBy) continue;
        const keyMatch = shortcut.key.toLowerCase() === key;
        const modifierMatch = shortcut.modifier === modifier || (!shortcut.modifier && !modifier);
        if (keyMatch && modifierMatch) {
          e.preventDefault();
          return;
        }
      }

      // Check page-specific shortcuts before generic global shortcuts (FU-SOT-SHORTCUT-NUMBER:
      // pages that bind Cmd/Ctrl+1..5 to their tabs must not be shadowed by global Cmd+1..3).
      const groups = legacyRef.current;
      if (groups) {
        for (const group of groups) {
          for (const shortcut of group.shortcuts) {
            const keyMatch = shortcut.key.toLowerCase() === key;
            const needsModifier = shortcut.key.length === 1 && /^[a-z0-9]$/i.test(shortcut.key);
            const modifierMatch = needsModifier ? modifier === "meta" : !modifier;

            if (keyMatch && modifierMatch) {
              e.preventDefault();
              shortcut.action();
              return;
            }
          }
        }
      }

      // Fall back to global shortcuts
      for (const shortcut of SHORTCUTS) {
        if (shortcut.ownedBy) continue;
        const keyMatch = shortcut.key.toLowerCase() === key;
        const modifierMatch = shortcut.modifier === modifier || (!shortcut.modifier && !modifier);
        const isQuestionMark = shortcut.key === "?" && e.key === "?";

        if ((keyMatch || isQuestionMark) && modifierMatch) {
          e.preventDefault();
          const now = Date.now();
          if (shortcut.category === "Navigation" && now - lastNavTime.current < 100) continue;
          lastNavTime.current = now;
          shortcut.handler();
          return;
        }
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isInputFocused]);

  return { shortcuts: SHORTCUTS };
}

export function useRouteKeyboardShortcuts() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // Straight to the cockpit: /app/keyflow-command is a redirect stub to it.
    const goHome = () => router.push("/app/command-center");
    const handleEscape = () => {
      // P263 R7-4, R8 (F8): with a layer open, kf:escape (also sent by the mobile back gesture) closes the topmost
      // layer (one whose action is in flight holds), and the page is not left
      if (closeTopmostLayer()) return;
      // If on a detail page, go back to list
      const segments = pathname.split("/").filter(Boolean);
      if (segments.length > 2 && segments[0] === "app") {
        const parentRoute = "/" + segments.slice(0, -1).join("/");
        router.push(parentRoute);
      }
    };

    window.addEventListener("kf:go-home", goHome);
    window.addEventListener("kf:escape", handleEscape);
    return () => {
      window.removeEventListener("kf:go-home", goHome);
      window.removeEventListener("kf:escape", handleEscape);
    };
  }, [router, pathname]);
}
