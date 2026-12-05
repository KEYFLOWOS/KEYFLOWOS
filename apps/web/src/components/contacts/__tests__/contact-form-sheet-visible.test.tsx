/**
 * FU-CONTACT-EDIT-DOOR: at phone width the contact form's sheet must end up visible.
 *
 * useIsMobile answers false on the first render and true after its effect. The sheet therefore mounts from the
 * desktop starting values (scale 0.95, opacity 0) and is then given the phone target. That target was { y: 0 }: it
 * named neither opacity nor scale, so the sheet stayed at opacity 0, an open form nobody could see. jsdom does not
 * run the animation, so this holds the rule that makes it come out right: whatever the sheet started from, the
 * target it is last given names every property it started with, and ends at opacity 1, scale 1 and y 0.
 *
 * Real here: the contact form. Mocked: framer-motion (records the values each motion.div is given), useIsMobile
 * (false, then true, as on a phone) and fetch.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

type MotionValues = Record<string, unknown>;
const seen = vi.hoisted(() => ({ renders: [] as Array<{ role: string | undefined; initial: Record<string, unknown>; animate: Record<string, unknown> }>, phone: true }));

vi.mock("framer-motion", async () => {
  const React = await import("react");
  const MotionDiv = React.forwardRef<HTMLDivElement, Record<string, unknown>>(function MotionDiv(props, ref) {
    const { initial, animate, exit: _exit, transition: _transition, ...rest } = props;
    seen.renders.push({ role: rest.role as string | undefined, initial: (initial ?? {}) as MotionValues, animate: (animate ?? {}) as MotionValues });
    return React.createElement("div", { ...rest, ref });
  });
  return {
    motion: { div: MotionDiv },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
  };
});
vi.mock("@/hooks/use-is-mobile", async () => {
  const React = await import("react");
  return {
    /** As the real hook: false on the first render, the device's answer after the effect. */
    useIsMobile: () => {
      const [mobile, setMobile] = React.useState(false);
      React.useEffect(() => setMobile(seen.phone), []);
      return mobile;
    },
  };
});

import { ContactForm } from "../contact-form";

/** The sheet's renders: the motion.div inside the dialog's backdrop (the backdrop is the one with role="dialog"). */
async function sheetRenders(phone: boolean) {
  seen.renders.length = 0;
  seen.phone = phone;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, statusText: "", json: async () => [], text: async () => "[]" })));
  render(<ContactForm onSubmit={async () => true} onCancel={() => {}} initialValues={{ firstName: "Tessa", lastName: "Quill" }} businessId="biz_1" />);
  await screen.findByText("Edit Contact");
  const sheet = () => seen.renders.filter((r) => r.role !== "dialog" && ("scale" in r.initial || "y" in r.initial));
  if (phone) await waitFor(() => expect(sheet().some((r) => "y" in r.initial)).toBe(true));
  return sheet();
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the contact form's sheet ends up visible", () => {
  it("at phone width: it mounts from the desktop start (opacity 0) and its last target brings it to opacity 1, scale 1, y 0", async () => {
    const renders = await sheetRenders(true);
    // The mount is the desktop start: this is what the phone target has to undo.
    expect(renders[0].initial).toMatchObject({ opacity: 0 });
    const last = renders[renders.length - 1];
    expect(last.initial).toHaveProperty("y");
    expect(last.animate).toMatchObject({ opacity: 1, scale: 1, y: 0 });
  });

  it("at phone width: the last target names every property any of its starts set", async () => {
    const renders = await sheetRenders(true);
    const started = new Set(renders.flatMap((r) => Object.keys(r.initial)));
    const last = renders[renders.length - 1];
    for (const property of started) expect(last.animate).toHaveProperty(property);
  });

  it("at desktop width: the target brings it to opacity 1 and scale 1", async () => {
    const renders = await sheetRenders(false);
    const last = renders[renders.length - 1];
    expect(last.initial).toMatchObject({ opacity: 0 });
    expect(last.animate).toMatchObject({ opacity: 1, scale: 1 });
  });
});
