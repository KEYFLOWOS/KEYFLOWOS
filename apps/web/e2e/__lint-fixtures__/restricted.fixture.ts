// Lint fixture for the e2e restricted-syntax rules (FU-E2E-LINT-FLOATING-PROMISES).
// Not a test: Playwright runs only *.spec.ts, and the normal lint run ignores this folder.
// Each line that must be reported ends with `// lint: <rule>`; every other line must be clean.
/* eslint-disable @typescript-eslint/no-unused-expressions */
import { expect, type Page } from "@playwright/test";

export async function restricted(page: Page): Promise<void> {
  const loc = page.getByRole("main");

  // Clean: a matcher is called, and catch/then sit on page calls, not on an expect.
  await expect(loc).toBeVisible();
  await page.waitForURL("**/x").catch(() => {});
  const text = await loc.innerText().then((t) => t.trim());
  expect(text).toBe("");

  // An expect with no matcher asserts nothing.
  await expect(loc, "no matcher"); // lint: no-restricted-syntax
  expect(loc); // lint: no-restricted-syntax
  await expect.soft(loc); // lint: no-restricted-syntax
  expect.poll(() => 1); // lint: no-restricted-syntax

  // A matcher named but not called asserts nothing.
  await expect(loc).toBeVisible; // lint: no-restricted-syntax
  expect(loc).not.toBeVisible; // lint: no-restricted-syntax

  // An expect whose failure is swallowed asserts nothing.
  await expect(loc).toBeVisible().catch(() => {}); // lint: no-restricted-syntax
  await expect(loc).toHaveCount(0).then(() => undefined, () => undefined); // lint: no-restricted-syntax
  await expect.soft(loc).not.toBeVisible().catch(() => null); // lint: no-restricted-syntax
}
