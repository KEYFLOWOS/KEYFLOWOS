/**
 * P297 (false-green audit, FG-WEB-TESTS): the trust-copy tests open every option list of a panel and then check every
 * string shown. A loop over `queryAllByText(/^\d+ options?$/)` that finds nothing opens nothing, and the check that
 * follows passes on the closed panel. This opens them and proves it: at least one list was found, and every one now
 * says "Hide options" (none is left closed).
 */
import { expect } from "vitest";
import { fireEvent, within, screen } from "@testing-library/react";

const CLOSED = /^\d+ options?$/;

export function openEveryOptionList(scope: HTMLElement = document.body): number {
  const q = scope === document.body ? screen : within(scope);
  const toggles = q.queryAllByText(CLOSED);
  expect(toggles.length, "no option list was found to open").toBeGreaterThan(0);
  for (const b of toggles) fireEvent.click(b);
  expect(q.queryAllByText(CLOSED), "an option list was left closed").toHaveLength(0);
  expect(q.getAllByText("Hide options"), "not every option list opened").toHaveLength(toggles.length);
  return toggles.length;
}
