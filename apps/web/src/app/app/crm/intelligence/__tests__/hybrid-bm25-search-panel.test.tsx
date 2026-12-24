import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  HybridBm25SearchPanel,
  type Bm25ContactCandidate,
} from "../hybrid-bm25-search-panel";

const TEST_CONTACTS: Bm25ContactCandidate[] = [
  {
    id: "c1",
    businessId: "biz_a",
    displayName: "Ariana Gomez",
    email: "ariana@caribhearing.tt",
    status: "CLIENT",
    relationshipHealth: "HOT",
  },
  {
    id: "c2",
    businessId: "biz_a",
    displayName: "Marcus Reid",
    email: "marcus@example.com",
    status: "LEAD",
    relationshipHealth: "AT_RISK",
  },
  {
    id: "c3",
    businessId: "biz_other_tenant",
    displayName: "Cross Tenant Leak",
    email: "secret@other.tt",
    status: "CLIENT",
    relationshipHealth: "HOT",
  },
];

describe("HybridBm25SearchPanel", () => {
  it("starts collapsed by default so contact intelligence stays uncluttered", () => {
    render(<HybridBm25SearchPanel businessId="biz_a" contacts={TEST_CONTACTS} />);
    const toggle = screen.getByRole("button", {
      name: /Deterministic Okapi BM25 Contact Search \(Engine E07\)/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Search Query/i)).toBeNull();
  });

  it("ranks same-tenant contacts with Okapi BM25, filters cross-tenant rows, and triggers selection", () => {
    const onSelect = vi.fn();
    render(
      <HybridBm25SearchPanel
        businessId="biz_a"
        contacts={TEST_CONTACTS}
        onSelectContact={onSelect}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: /Deterministic Okapi BM25 Contact Search \(Engine E07\)/i,
      }),
    );

    expect(screen.getByText(/Cross-Tenant Filtered: 1/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Search Query/i), {
      target: { value: "hot client" },
    });

    const results = screen.getByRole("list", { name: /BM25 Ranked Contacts/i });
    const items = within(results).getAllByRole("listitem");
    expect(items.length).toBe(1);
    expect(items[0]).toHaveTextContent(/Ariana Gomez/i);
    expect(items[0]).not.toHaveTextContent(/Cross Tenant Leak/i);

    fireEvent.click(within(items[0]).getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith("c1");
  });
});
