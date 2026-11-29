/**
 * P237 R4 (F6, WEDGE ruling): the page header's publish control is the store status unit. Take Offline asks for
 * "paused" and Go Live for "active" (never a store-enabled write on its own); it is disabled and busy while the status
 * controls wait, and says "Saving…" while a status change runs. Both header components take the same props.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(() => Promise.resolve("")) } }));

import { StoreHeaderActions } from "../store-header-actions";
import { StoreHeader } from "../store-header";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe.each([
  ["StoreHeaderActions", StoreHeaderActions],
  ["StoreHeader", StoreHeader],
] as const)("%s: the publish control is the status unit", (_name, Header) => {
  const renderWith = (p: { storeEnabled: boolean; saving?: boolean; busy?: boolean }) => {
    const onStoreStatusChange = vi.fn(() => Promise.resolve());
    render(<Header storeEnabled={p.storeEnabled} publicUrl="" onStoreStatusChange={onStoreStatusChange} saving={p.saving ?? false} busy={p.busy ?? false} />);
    return onStoreStatusChange;
  };
  it("Take Offline on a published store asks for 'paused'", () => {
    const change = renderWith({ storeEnabled: true });
    fireEvent.click(screen.getByRole("button", { name: "Take Offline" }));
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith("paused");
  });
  it("Go Live on an unpublished store asks for 'active'", () => {
    const change = renderWith({ storeEnabled: false });
    fireEvent.click(screen.getByRole("button", { name: "Go Live" }));
    expect(change).toHaveBeenCalledWith("active");
  });
  it("while the status controls wait: disabled, aria-busy, and a press asks for nothing", () => {
    const change = renderWith({ storeEnabled: true, busy: true });
    const control = screen.getByRole("button", { name: "Take Offline" });
    expect(control).toBeDisabled();
    expect(control.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(control);
    expect(change).not.toHaveBeenCalled();
  });
  it("while a status change runs it says Saving…", () => {
    renderWith({ storeEnabled: true, saving: true, busy: true });
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Take Offline" })).toBeNull();
  });
  it("control: not busy, the control is enabled and not aria-busy", () => {
    renderWith({ storeEnabled: true });
    const control = screen.getByRole("button", { name: "Take Offline" });
    expect(control).toBeEnabled();
    expect(control.getAttribute("aria-busy")).toBeNull();
  });
});
