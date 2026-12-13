/**
 * SWP-SHELL-MINOR (v1 launch track, step 5, web): the offline banner stays
 * silent in the DOM and accessibility tree while the browser is online, and
 * mounts its polite status region only when offline.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const mockUseServiceWorker = vi.fn(() => ({ isOffline: false }));

vi.mock("@/hooks/use-service-worker", () => ({
  useServiceWorker: () => mockUseServiceWorker(),
}));

import { OfflineBanner } from "../offline-banner";

afterEach(() => {
  cleanup();
  mockUseServiceWorker.mockReset();
});

describe("SWP-SHELL-MINOR — OfflineBanner", () => {
  it("renders nothing and stays silent to screen readers while online", () => {
    mockUseServiceWorker.mockReturnValue({ isOffline: false });
    const { container } = render(<OfflineBanner />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/offline/i)).toBeNull();
  });

  it("announces the offline banner politely when offline", () => {
    mockUseServiceWorker.mockReturnValue({ isOffline: true });
    render(<OfflineBanner />);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("You're offline. Reconnect to load and save your work.");
  });

  it("mounts on offline transition and unmounts cleanly when back online", () => {
    mockUseServiceWorker.mockReturnValue({ isOffline: false });
    const { rerender, container } = render(<OfflineBanner />);
    expect(container.firstChild).toBeNull();

    mockUseServiceWorker.mockReturnValue({ isOffline: true });
    rerender(<OfflineBanner />);
    expect(screen.getByRole("status")).toBeInTheDocument();

    mockUseServiceWorker.mockReturnValue({ isOffline: false });
    rerender(<OfflineBanner />);
    expect(container.firstChild).toBeNull();
  });
});
