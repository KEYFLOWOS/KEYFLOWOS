import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { Contact } from "@/lib/client";
import { CrmRfmSegmentationPanel } from "../rfm-segmentation-panel";

describe("CrmRfmSegmentationPanel", () => {
  afterEach(() => {
    cleanup();
  });

  const fixedNow = Date.parse("2026-12-23T00:00:00Z");

  const contacts: Contact[] = [
    {
      id: "c_champ",
      firstName: "Asha",
      lastName: "Persad",
      email: "asha@example.com",
      lastContactedAt: "2026-12-21T00:00:00Z",
      bookingFrequency: 12,
      lifetimeValue: 18500,
      doNotContact: false,
    },
    {
      id: "c_loyal",
      firstName: "Devon",
      lastName: "Clarke",
      email: "devon@example.com",
      lastContactedAt: "2026-12-10T00:00:00Z",
      bookingFrequency: 6,
      lifetimeValue: 7200,
      doNotContact: false,
    },
    {
      id: "c_dnc_risk",
      firstName: "Kiran",
      lastName: "Singh",
      email: "kiran@example.com",
      lastContactedAt: "2026-06-01T00:00:00Z",
      bookingFrequency: 8,
      lifetimeValue: 9400,
      doNotContact: true,
    },
    {
      id: "c_dormant",
      firstName: "Nadia",
      lastName: "Ali",
      email: "nadia@example.com",
      lastContactedAt: "2026-02-01T00:00:00Z",
      bookingFrequency: 1,
      lifetimeValue: 200,
      doNotContact: false,
    },
  ];

  it("stays collapsed by default, scores contacts deterministically with RFM quintiles, and surfaces DNC outreach block", () => {
    render(<CrmRfmSegmentationPanel contacts={contacts} referenceNowMs={fixedNow} />);

    expect(screen.queryByTestId("crm-rfm-body")).toBeNull();

    fireEvent.click(screen.getByTestId("crm-rfm-toggle"));
    const list = screen.getByTestId("crm-rfm-list");

    expect(list.textContent).toContain("Asha Persad");
    expect(list.textContent).toContain("Champion");
    expect(screen.getByTestId("dnc-badge-c_dnc_risk").textContent).toContain("DNC · Outreach Blocked");
    expect(list.textContent).toContain("Respect Do-Not-Contact consent");

    // Filter by Champion segment
    fireEvent.click(screen.getByRole("button", { name: /^Champion \(1\)$/i }));
    expect(screen.getByTestId("crm-rfm-list").textContent).toContain("Asha Persad");
    expect(screen.getByTestId("crm-rfm-list").textContent).not.toContain("Nadia Ali");
  });

  it("renders honest empty state when zero contacts are loaded", () => {
    render(<CrmRfmSegmentationPanel contacts={[]} referenceNowMs={fixedNow} />);
    fireEvent.click(screen.getByTestId("crm-rfm-toggle"));
    expect(screen.getByTestId("crm-rfm-body").textContent).toMatch(/No loaded contacts available yet/i);
  });
});
