/**
 * FU-SOT-IDLE-FINAL-NO-CLIENT-ONLY: useBusinessSettings() must tell "not hydrated yet" apart from "no business",
 * matching legacy-modules.ts (WHS-W12), so a consumer treating status === "idle" as a final "no business" (such as
 * Sales > Orders) never settles on a refusal during SSR or the hydrating commit on a hard load.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import * as api from "../api";
import { resetBusinessSettings, useBusinessSettings } from "../business-settings";

const BIZ = "biz_hydration_check";

function tokenFor(sub: string): string {
  const encode = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${encode({ alg: "none" })}.${encode({ sub })}.sig`;
}

describe("FU-SOT-IDLE-FINAL-NO-CLIENT-ONLY: useBusinessSettings hydration status", () => {
  const apiGetSpy = vi.spyOn(api, "apiGet");

  beforeEach(() => {
    resetBusinessSettings();
    apiGetSpy.mockReset();
    window.localStorage.clear();
  });

  afterEach(() => {
    resetBusinessSettings();
    window.localStorage.clear();
  });

  it("reports loading (never idle) on SSR and during hydration when reading the stored business, then resolves ready", async () => {
    window.localStorage.setItem("kf_token", tokenFor("owner_hyd"));
    window.localStorage.setItem("kf_business_id", BIZ);

    let resolveGet!: (v: { data: Record<string, unknown>; error: null; status: number }) => void;
    apiGetSpy.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveGet = resolve;
        }) as ReturnType<typeof api.apiGet>,
    );

    const seen: string[] = [];
    function Probe() {
      const { status, sells } = useBusinessSettings();
      const label = status === "ready" ? `${status}:${sells}` : status;
      seen.push(label);
      return <p data-testid="probe">{label}</p>;
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(<Probe />);
    const serverRendered = [...seen];
    seen.length = 0;

    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(container, <Probe />);
      });

      // Neither SSR nor any render of the hydrating commit may report "idle".
      expect(serverRendered).toEqual(["loading"]);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen).not.toContain("idle");

      // Only the real stored business is requested — never a hydration sentinel.
      expect(apiGetSpy).toHaveBeenCalledTimes(1);
      expect(apiGetSpy.mock.calls[0]?.[0]).toBe(`/identity/businesses/${BIZ}`);

      await act(async () => {
        resolveGet({ data: { id: BIZ, sells: "products", advancedCrm: false, depth: {} }, error: null, status: 200 });
      });

      await waitFor(() => expect(container.textContent).toBe("ready:products"));
    } finally {
      act(() => root?.unmount());
      container.remove();
    }
  });

  it("transitions from loading during SSR to idle on the client when no business is stored, with zero requests", async () => {
    const seen: string[] = [];
    function Probe() {
      const { status, businessId } = useBusinessSettings();
      const label = `${status}:${businessId ?? "none"}`;
      seen.push(label);
      return <p>{label}</p>;
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(<Probe />);
    const serverRendered = [...seen];
    seen.length = 0;

    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(container, <Probe />);
      });

      expect(serverRendered).toEqual(["loading:none"]);
      await waitFor(() => expect(container.textContent).toBe("idle:none"));
      expect(apiGetSpy).not.toHaveBeenCalled();
    } finally {
      act(() => root?.unmount());
      container.remove();
    }
  });

  it("reports idle on both SSR and client when the caller explicitly passes null", async () => {
    const seen: string[] = [];
    function Probe() {
      const { status, businessId } = useBusinessSettings(null);
      const label = `${status}:${businessId ?? "none"}`;
      seen.push(label);
      return <p>{label}</p>;
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(<Probe />);
    const serverRendered = [...seen];
    seen.length = 0;

    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(container, <Probe />);
      });

      expect(serverRendered).toEqual(["idle:none"]);
      expect(container.textContent).toBe("idle:none");
      expect(apiGetSpy).not.toHaveBeenCalled();
    } finally {
      act(() => root?.unmount());
      container.remove();
    }
  });
});
