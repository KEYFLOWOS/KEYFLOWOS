/**
 * FU-PRODUCT-FORM-LEAVE-WHILE-SAVING (Option C, RND-PRODUCT-FORM-LEAVE-WHILE-SAVING §5.2 C).
 *
 * Tab-scoped counter of in-flight mutating API requests. A single `beforeunload` listener
 * is attached ONLY while the count is above 0 (0 -> 1) and removed immediately when the
 * last write settles (1 -> 0), preserving bfcache when idle and holding the document on
 * browsers that honour `beforeunload` while any counted write is still in flight.
 */

let writesInFlight = 0;

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (writesInFlight <= 0) return;
  event.preventDefault();
  event.returnValue = "";
}

function attachListener(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeunload", onBeforeUnload);
}

function detachListener(): void {
  if (typeof window === "undefined") return;
  window.removeEventListener("beforeunload", onBeforeUnload);
}

/**
 * Mark one logical write request as in flight. Returns an idempotent `end()` callback
 * that decrements the counter at most once and detaches the `beforeunload` listener when
 * the count returns to 0.
 */
export function beginWriteInFlight(): () => void {
  writesInFlight += 1;
  if (writesInFlight === 1) {
    attachListener();
  }
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (writesInFlight > 0) {
      writesInFlight -= 1;
    }
    if (writesInFlight === 0) {
      detachListener();
    }
  };
}

export function getWritesInFlightCount(): number {
  return writesInFlight;
}

export function hasWritesInFlight(): boolean {
  return writesInFlight > 0;
}
