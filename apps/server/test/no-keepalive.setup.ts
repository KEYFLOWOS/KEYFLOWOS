import http from 'node:http';
import https from 'node:https';
import { afterAll } from 'vitest';

/**
 * P289 (FG-MAIN-FLAKES):
 * Node 22 enables `keepAlive: true` on `http.globalAgent` and `https.globalAgent`
 * by default. In server integration/e2e suites, `supertest` (`superagent`) reuses
 * pooled keep-alive sockets against ephemeral NestJS HTTP test servers whose
 * default `keepAliveTimeout` is 5s, causing sporadic `ECONNRESET: Connection reset
 * by peer` flakes under CI load (observed in `invoice-status-events` A9-R2 and
 * `booking-concurrency` V1-16 on main push runs).
 *
 * Disabling keep-alive on the Node global agents prevents stale pooled socket
 * reuse across requests without altering any test assertion or production code.
 */
http.globalAgent.keepAlive = false;
https.globalAgent.keepAlive = false;

afterAll(() => {
  http.globalAgent.destroy();
  https.globalAgent.destroy();
});
