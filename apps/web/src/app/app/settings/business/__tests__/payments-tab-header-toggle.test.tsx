/**
 * P297 (found by the console.error check, which caught React's "In HTML, <button> cannot be a descendant of <button>"):
 * the Bank Transfer and Cash cards put their on/off switch inside the card header's expand button. A button in a
 * button is invalid HTML (assistive tech reads one control), and a press on the switch reached the header too, so it
 * also opened or closed the card. The switch now sits beside the header's button.
 * Round 2 (review A): each card's open state is read from a line only the open card shows (the Cash card's own body
 * text, not a null), so the header-opens and switch-does-not-open checks are real for both cards. The header has no
 * aria-expanded and the switch no role="switch" / aria-checked / name (pre-existing; a board row), so neither is read.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PaymentsTab } from "../payments-tab";

const BUSINESS = "biz_p297_pay";
const json = (status: number, body: unknown) => {
  const text = JSON.stringify(body);
  return { ok: status < 300, status, statusText: "OK", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
};
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "token-p297");
  window.localStorage.setItem("kf_business_id", BUSINESS);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return new URL(url, "http://localhost").pathname.endsWith(`/identity/businesses/${BUSINESS}`)
      ? json(200, { id: BUSINESS, address: "1 Frederick St", metaData: {} })
      : json(404, { message: "Not stubbed" });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });

/** The card's header button, found by its title. */
const header = (title: string) => screen.getByText(title, { selector: "h3" }).closest("button")!;
/** The on/off switch in the card's header row (the row's other button). */
function switchOf(title: string): HTMLButtonElement {
  const row = header(title).parentElement!;
  const others = Array.from(row.querySelectorAll("button")).filter((b) => b !== header(title) && !header(title).contains(b));
  expect(others, `${title}: the header row has no switch beside its button`).toHaveLength(1);
  return others[0] as HTMLButtonElement;
}

describe("P297: the payment cards' switches are not inside the header button", () => {
  it("no button on the tab contains another button", async () => {
    render(<PaymentsTab />);
    await screen.findByText("Bank Transfer", { selector: "h3" });
    const nested = Array.from(document.querySelectorAll("button")).filter((b) => b.querySelector("button"));
    expect(nested.map((b) => (b.textContent ?? "").slice(0, 40))).toEqual([]);
  });
  for (const [title, field] of [["Bank Transfer", /^Bank Name/], ["Cash / In-Person", /When enabled, customers will see an option to pay with cash/]] as const) {
    it(`${title}: a press on the switch turns it on and leaves the card closed; a press on the header opens it`, async () => {
      render(<PaymentsTab />);
      await screen.findByText(title, { selector: "h3" });
      const before = switchOf(title).className;
      fireEvent.click(switchOf(title));
      expect(switchOf(title).className, "the switch did not change").not.toBe(before);
      expect(screen.queryByText(field), "closed before any press? the switch also opened the card").toBeNull();
      fireEvent.click(header(title));
      expect(await screen.findByText(field), "the header did not open the card").toBeTruthy();
    });
  }
});
