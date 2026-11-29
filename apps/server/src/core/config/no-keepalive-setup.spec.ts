import http from 'node:http';
import { describe, it, expect } from 'vitest';
import request from 'supertest';

describe('P289 (FG-MAIN-FLAKES): no-keepalive.setup.js binds unbound supertest servers synchronously so concurrent requests never hit ECONNRESET/ECONNREFUSED', () => {
  it('[P289-ST01] keeps an unbound http.Server bound across concurrent supertest requests without premature server.close()', async () => {
    const srv = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    });

    try {
      expect(srv.address()).toBeNull();
      const req1 = request(srv).get('/first') as unknown as { _server?: unknown } & Promise<{ status: number; text: string }>;
      const req2 = request(srv).get('/second') as unknown as { _server?: unknown } & Promise<{ status: number; text: string }>;

      // Synchronous srv.listen(0) in serverAddress ensures supertest sees non-null address()
      // and never stores this._server to tear down the socket when req1 finishes first.
      expect(req1._server).toBeFalsy();
      expect(req2._server).toBeFalsy();
      expect(srv.listening).toBe(true);

      const res1 = await req1;
      expect(res1.status).toBe(200);
      expect(srv.listening).toBe(true);

      const res2 = await req2;
      expect(res2.status).toBe(200);
      expect(res2.text).toBe('ok');
    } finally {
      if (srv.listening) {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
  });
});
