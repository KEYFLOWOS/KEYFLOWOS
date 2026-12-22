/**
 * FU-CED-DRAWER-ANIMATION-PHONE:
 * RecordDetailDrawer must always animate both axes to `{ x: 0, y: 0 }` and declare both axes in
 * `initial` / `exit`, matching SideSheet (`side-sheet.tsx`). Otherwise when `useIsMobile()` flips
 * from its SSR-safe `false` initial state to `true` on phones (< 640px), `initial={{ x: "100%" }}`
 * followed by `animate={{ y: 0 }}` leaves the drawer stuck off-screen at `translateX(100%)`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  isMobile: false,
  motionDivProps: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/hooks/use-is-mobile", () => ({
  useIsMobile: () => h.isMobile,
}));

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  motion: {
    div: ({ children, initial, animate, exit, ...rest }: Record<string, unknown> & { children?: ReactNode }) => {
      h.motionDivProps.push({ initial, animate, exit, className: rest.className });
      return (
        <div
          data-initial={JSON.stringify(initial)}
          data-animate={JSON.stringify(animate)}
          data-exit={JSON.stringify(exit)}
          className={typeof rest.className === "string" ? rest.className : undefined}
          tabIndex={typeof rest.tabIndex === "number" ? rest.tabIndex : undefined}
        >
          {children}
        </div>
      );
    },
  },
}));

import { RecordDetailDrawer } from "../record-detail-drawer";

function panelProps(): Record<string, unknown> {
  // The second motion.div is the sliding drawer panel (the first is the opacity backdrop).
  const panel = h.motionDivProps.find((p) => {
    const a = p.animate as Record<string, unknown> | undefined;
    return a && ("x" in a || "y" in a);
  });
  expect(panel, "drawer panel motion.div must be rendered").toBeDefined();
  return panel!;
}

beforeEach(() => {
  h.isMobile = false;
  h.motionDivProps = [];
});

afterEach(() => {
  cleanup();
});

describe("FU-CED-DRAWER-ANIMATION-PHONE: RecordDetailDrawer phone-width animation", () => {
  it("always animates both x and y to 0 so flipping from desktop (false) to phone (true) never leaves x stuck at 100%", () => {
    h.isMobile = false;
    const { rerender } = render(
      <RecordDetailDrawer open onClose={vi.fn()} entity="quote" title="Quote Q-1" />,
    );
    const desktopPanel = panelProps();
    expect(desktopPanel.initial).toEqual({ x: "100%", y: 0 });
    expect(desktopPanel.animate).toEqual({ x: 0, y: 0 });
    expect(desktopPanel.exit).toEqual({ x: "100%", y: 0 });

    // Simulate useIsMobile resolving to true on <640px phone after mount
    h.motionDivProps = [];
    h.isMobile = true;
    rerender(<RecordDetailDrawer open onClose={vi.fn()} entity="quote" title="Quote Q-1" />);
    const phonePanel = panelProps();
    expect(phonePanel.initial).toEqual({ x: 0, y: "100%" });
    expect(phonePanel.animate).toEqual({ x: 0, y: 0 });
    expect(phonePanel.exit).toEqual({ x: 0, y: "100%" });
  });
});
