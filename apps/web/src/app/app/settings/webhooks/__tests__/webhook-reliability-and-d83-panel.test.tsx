import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WebhookReliabilityAndD83Panel } from "../webhook-reliability-and-d83-panel";

describe("WebhookReliabilityAndD83Panel", () => {
  it("starts collapsed by default so webhook settings stay uncluttered", () => {
    render(<WebhookReliabilityAndD83Panel />);
    const toggle = screen.getByRole("button", {
      name: /Webhook Security & Outbox Reliability Inspector/i,
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(/Endpoint URL/i)).toBeNull();
  });

  it("strips secret webhook path and query tokens under RULE-D-83, computes order-independent E02 hashes, and renders bounded E09 backoff", () => {
    render(<WebhookReliabilityAndD83Panel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Webhook Security & Outbox Reliability Inspector/i,
      }),
    );

    // RULE-D-83: host preserved, secret path & query token stripped completely
    fireEvent.change(screen.getByLabelText(/Endpoint URL/i), {
      target: {
        value: "https://hooks.slack.com/services/T123/B456/TOPSECRETTOKEN?api_key=leak999",
      },
    });
    expect(screen.getByText(/host=hooks\.slack\.com/i)).toBeTruthy();
    expect(screen.queryByText(/TOPSECRETTOKEN/i)).toBeNull();
    expect(screen.queryByText(/leak999/i)).toBeNull();

    // E02: key order independence ({"amountCents":12500,"event":"invoice.paid"} hashes identically)
    const initialHashEl = screen.getByText(/Canonical Request Hash:/i);
    const initialText = initialHashEl.textContent ?? "";
    fireEvent.change(screen.getByLabelText(/Webhook Payload JSON/i), {
      target: { value: '{"amountCents":12500,"event":"invoice.paid"}' },
    });
    expect(screen.getByText(/Canonical Request Hash:/i).textContent).toBe(initialText);

    // E09: 5 deterministic retry schedule entries rendered
    const schedule = screen.getByRole("list", { name: /Retry Backoff Schedule/i });
    expect(within(schedule).getAllByRole("listitem").length).toBe(5);
  });
});
