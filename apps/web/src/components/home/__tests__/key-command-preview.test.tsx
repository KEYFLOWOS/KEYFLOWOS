import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { KeyCommandPreview, KEY_PREVIEW_SCENARIOS } from "../key-command-preview";

afterEach(() => {
  cleanup();
});

describe("KeyCommandPreview", () => {
  it("renders the default scenario and switches across all four KEY workflows", () => {
    render(<KeyCommandPreview />);
    expect(screen.getByText(KEY_PREVIEW_SCENARIOS[0].prompt)).toBeInTheDocument();

    for (const scenario of KEY_PREVIEW_SCENARIOS.slice(1)) {
      fireEvent.click(screen.getByRole("tab", { name: scenario.label }));
      expect(screen.getByText(scenario.prompt)).toBeInTheDocument();
      expect(screen.getByText(scenario.reply)).toBeInTheDocument();
    }
  });

  it("toggles the human-in-the-loop approval preview state per scenario", () => {
    render(<KeyCommandPreview />);
    const approveBtn = screen.getByRole("button", { name: /try approval step/i });
    fireEvent.click(approveBtn);
    expect(screen.getByText(KEY_PREVIEW_SCENARIOS[0].approvedNote)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /preview confirmed/i })).toBeInTheDocument();
  });
});
