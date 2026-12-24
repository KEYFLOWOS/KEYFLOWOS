import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { StoreHeaderActions } from "../store-header-actions";

describe("StoreHeaderActions Edit Appearance shortcut", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders a 1-tap Edit Appearance button when onEditAppearance is provided and invokes it on click", () => {
    const onEditAppearance = vi.fn();
    render(
      <StoreHeaderActions
        storeEnabled={true}
        publicUrl="https://keyflowos.com/book/demo"
        onStoreStatusChange={vi.fn().mockResolvedValue(undefined)}
        saving={false}
        busy={false}
        onEditAppearance={onEditAppearance}
        isDesignActive={false}
      />,
    );

    const btn = screen.getByRole("button", { name: /Edit Appearance/i });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onEditAppearance).toHaveBeenCalledTimes(1);
  });

  it("omits Edit Appearance button when onEditAppearance is not passed", () => {
    render(
      <StoreHeaderActions
        storeEnabled={false}
        publicUrl=""
        onStoreStatusChange={vi.fn().mockResolvedValue(undefined)}
        saving={false}
        busy={false}
      />,
    );

    expect(screen.queryByRole("button", { name: /Edit Appearance/i })).toBeNull();
  });
});
