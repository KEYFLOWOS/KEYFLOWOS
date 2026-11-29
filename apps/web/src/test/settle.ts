/**
 * P297 (act() batches): let what a render or an action started (a read's promise, a timer of 0) land inside act, so
 * its state updates are part of the test (React warned "An update to X inside a test was not wrapped in act(...)"
 * when they landed after the test had asserted, or after it had ended). Call it before asserting on what those
 * updates show.
 */
import { act } from "@testing-library/react";

export async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/**
 * P297: a click whose handler awaits (a write, then a toast, a reload): the click and the whole of what the handler
 * awaits land inside act. The element is found before act starts (a findBy waits outside act, as it must).
 */
export async function clickAndSettle(element: Element, ms = 30): Promise<void> {
  const { fireEvent } = await import("@testing-library/react");
  await act(async () => {
    fireEvent.click(element);
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
