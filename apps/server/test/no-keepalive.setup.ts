import http from 'node:http';
import https from 'node:https';
import { afterAll } from 'vitest';
import supertest from 'supertest';

/**
 * P289 (FG-MAIN-FLAKES):
 * 1. Disables `keepAlive` on `http.globalAgent` and `https.globalAgent` so raw
 *    Node 22 HTTP client requests in tests never reuse a half-closed pooled socket.
 * 2. Prevents `supertest` concurrent `ECONNRESET: Connection reset by peer` flakes
 *    across all integration suites that call `await app.init()` without binding a port:
 *    In `supertest@7.2.2/lib/test.js`, when an unbound `http.Server` receives
 *    concurrent requests (`Promise.all` in `booking-concurrency` V1-16, or an async
 *    event-listener request inside `invoice-status-events` A9-R2), Request #1 calls
 *    `app.listen(0)` and stores `this._server = app`, concurrent Request #2 piggybacks
 *    on that bound port, and when Request #1 finishes first it calls `server.close()`
 *    underneath in-flight Request #2.
 *    Binding unbound `http.Server` instances once on `127.0.0.1:0` (with `unref()` +
 *    `afterAll` cleanup) ensures `app.address()` is non-null before `supertest` runs,
 *    so `supertest` never tears down the server mid-flight while `app.close()` / `afterAll`
 *    still cleanly closes it at suite end.
 */
http.globalAgent.keepAlive = false;
https.globalAgent.keepAlive = false;

const autoBoundServers = new Set<http.Server>();

type SupertestTestCtor = {
  prototype: {
    serverAddress: (app: unknown, path: string) => string;
    __kfPersistentBindPatched?: boolean;
  };
};

const TestCtor = (supertest as unknown as { Test?: SupertestTestCtor }).Test;
if (TestCtor?.prototype?.serverAddress && !TestCtor.prototype.__kfPersistentBindPatched) {
  const origServerAddress = TestCtor.prototype.serverAddress;
  TestCtor.prototype.serverAddress = function patchedServerAddress(app: unknown, path: string) {
    const srv = app as Partial<http.Server> | null | undefined;
    if (
      srv &&
      typeof srv.address === 'function' &&
      typeof srv.listen === 'function' &&
      !srv.address()
    ) {
      srv.listen(0, '127.0.0.1');
      if (typeof srv.unref === 'function') {
        srv.unref();
      }
      autoBoundServers.add(srv as http.Server);
    }
    return origServerAddress.call(this, app, path);
  };
  TestCtor.prototype.__kfPersistentBindPatched = true;
}

afterAll(async () => {
  const closing: Array<Promise<void>> = [];
  for (const srv of autoBoundServers) {
    if (srv.listening) {
      closing.push(
        new Promise((resolve) => {
          srv.close(() => resolve());
        }),
      );
    }
  }
  autoBoundServers.clear();
  if (closing.length > 0) {
    await Promise.all(closing);
  }
  http.globalAgent.destroy();
  https.globalAgent.destroy();
});
