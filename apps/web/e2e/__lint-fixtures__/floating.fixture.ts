// Lint fixture for the e2e floating-promise rules (FU-E2E-LINT-FLOATING-PROMISES).
// Not a test: Playwright runs only *.spec.ts, and the normal lint run ignores this folder.
// Each line that must be reported ends with `// lint: <rule>`; every other line must be clean.
// apps/web/src/__tests__/e2e-lint-floating-promises.test.ts holds the two sets equal.
import { expect, type BrowserContext, type Page } from "@playwright/test";

async function ready(page: Page): Promise<void> {
  await expect(page.getByRole("main")).toBeVisible();
}

export async function floating(page: Page, context: BrowserContext): Promise<void> {
  const loc = page.getByRole("main");

  // Awaited forms stay clean.
  await expect(loc).toBeVisible();
  await expect(loc, "with a message").toHaveCount(0);
  await expect(loc).not.toBeVisible();
  await expect.soft(loc).toBeVisible();
  await expect.poll(() => 1).toBe(1);
  await ready(page);
  await context.route("**/x", (route) => route.abort());
  expect(1).toBe(1);
  expect.soft("a").toBe("a");
  await page.goto("/").catch(() => null);

  // An un-awaited web-first matcher, helper, route or poll floats.
  expect(loc).toBeVisible(); // lint: @typescript-eslint/no-floating-promises
  expect(loc).not.toHaveCount(0); // lint: @typescript-eslint/no-floating-promises
  expect.soft(loc).toBeVisible(); // lint: @typescript-eslint/no-floating-promises
  expect.poll(() => 1).toBe(1); // lint: @typescript-eslint/no-floating-promises
  ready(page); // lint: @typescript-eslint/no-floating-promises
  context.route("**/y", (route) => route.abort()); // lint: @typescript-eslint/no-floating-promises
  void ready(page); // lint: @typescript-eslint/no-floating-promises

  // A named async arrow called without await (the regex guard's R3).
  const wait = async () => {
    await ready(page);
  };
  wait(); // lint: @typescript-eslint/no-floating-promises

  // An alias of expect, un-awaited (the regex guard's M12 and N6).
  (0, expect)(loc).toBeVisible(); // lint: @typescript-eslint/no-floating-promises
  const check = expect;
  check(loc).toHaveCount(0); // lint: @typescript-eslint/no-floating-promises
}
