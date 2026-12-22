/**
 * Setup for vitest.unit.config.ts (FU-UNIT-MOCK-ISOLATION): runs before every
 * unit spec file.
 *
 * Installs the unit network guard (helpers/unit-network-guard.js): a request
 * to a host that is not loopback is refused before anything is resolved or
 * sent, so a provider SDK whose vi.mock did not bind fails its test instead of
 * calling the provider. Installing it also takes the proxy variables
 * (HTTPS_PROXY and the like) out of this worker's environment: a unit spec
 * never needs a proxy, and a loopback proxy can relay out. The checks below
 * fail the test (or, for a request made in a file's last hook, the file) that
 * was refused, even when the code under test swallowed the error. They run
 * after the spec's own hooks.
 *
 * JavaScript for the same reason as the helper: TS6059 under rootDir ./src.
 */
import { afterAll, afterEach, vi } from 'vitest';
import { assertNoUnitNetworkViolations, installUnitNetworkGuard } from './helpers/unit-network-guard.js';
import './no-keepalive.setup.js';

installUnitNetworkGuard('vitest.unit.config.ts');

// Captured before any spec can call vi.useFakeTimers() so the yield cannot stall.
const realSetImmediate = globalThis.setImmediate;

// TEST-FAKE-TIMERS-RESET (FU-L-007): restore real timers after every test before
// yielding so a failing assertion under isolate:false can never leak fake timers.
afterEach(() => {
  if (vi.isFakeTimers()) vi.useRealTimers();
});
afterEach(() => assertNoUnitNetworkViolations());
// Yield one macrotask tick between tests so back-to-back synchronous AST
// census tests (e.g. rest-scope-census) let Node drain Vitest 3's worker
// birpc onTaskUpdate IPC replies instead of hitting birpc's 60s RPC timeout.
afterEach(() => new Promise((resolve) => realSetImmediate(resolve)));
afterAll(() => assertNoUnitNetworkViolations());
