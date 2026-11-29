import { test, expect, settle } from "./journeys/journey-helpers";

/**
 * SEND-TO-ACCOUNTANT R1 (board P348; review B, P231 worker, real Chromium, MINOR): with real keyboard input, the
 * accountant box's Escape reached the window, where the app's own Escape shortcuts listen (use-app-layout,
 * new-entity-menu, keyboard shortcuts, KEY and others).
 *
 * The box kept the Escape from the window in its own document listener, after the overlay stack's. Under real input the
 * browser runs a microtask checkpoint between listeners: the stack's listener closed the box, React unmounted it, and
 * the box's listener was removed before it ran. A synthetic dispatchEvent (jsdom, STA-09) has no checkpoint there, so it
 * passed. Live only (E2E_LIVE=1; README in e2e/journeys).
 *
 *   AK-01  RED-BEFORE  Escape pressed on the keyboard closes the box, and no window keydown listener sees it
 */
test.describe("the accountant box keeps its Escape from the window under real keyboard input (P348 R1, review B)", () => {
  test("AK-01: a real Escape closes the box, and the window never sees it", async ({ page }) => {
    await page.goto("/app/reports");
    await settle(page, 1_500);
    const door = page.getByRole("button", { name: "Send to my accountant" }).filter({ visible: true }).first();
    await expect(door).toBeEnabled();
    await door.click();
    const dialog = page.getByRole("dialog", { name: "Send accountant export" });
    await expect(dialog).toBeVisible();
    // A window listener, as the app's Escape shortcuts are: it records every Escape that reaches the window.
    await page.evaluate(() => {
      (window as unknown as { __escapesAtWindow: number }).__escapesAtWindow = 0;
      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") (window as unknown as { __escapesAtWindow: number }).__escapesAtWindow += 1;
      });
    });
    const before = page.url();
    await page.keyboard.press("Escape");
    await expect(dialog, "Escape closes the box").toBeHidden();
    // At b1cc59b6: 1 (the box was unmounted before its own listener could keep the Escape from the window).
    expect(await page.evaluate(() => (window as unknown as { __escapesAtWindow: number }).__escapesAtWindow), "Escapes the window saw").toBe(0);
    expect(page.url(), "nothing behind the box acted on the Escape").toBe(before);
  });
});
