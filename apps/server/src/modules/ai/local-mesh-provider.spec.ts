import { describe, expect, it, vi } from 'vitest';
import { LocalMeshProviderService } from './local-mesh-provider.service';

describe('LocalMeshProviderService (NestJS KEY-MESH Bridge)', () => {
  it('routes chatLocal to Ollama when online and returns $0 cost', async () => {
    const svc = new LocalMeshProviderService();
    vi.spyOn(svc, 'getHostMemoryHealth').mockReturnValue({
      freeRamGB: 14,
      totalRamGB: 32,
      ramUsedPct: 56,
      healthy: true,
    });

    const mockFetch = vi.fn(async (url: string | URL) => {
      const s = String(url);
      if (s.includes('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }), { status: 200 });
      }
      if (s.includes('/v1/models')) {
        return new Response('', { status: 503 });
      }
      if (s.includes('/api/chat')) {
        return new Response(JSON.stringify({ message: { content: 'Sovereign local reply' } }), { status: 200 });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await svc.chatLocal([{ role: 'user', content: 'Hello KEY' }], {
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provider).toBe('ollama');
      expect(res.model).toBe('qwen2.5-coder:7b');
      expect(res.content).toBe('Sovereign local reply');
      expect(res.costUsd).toBe(0);
    }
  });

  it('sheds local AI gracefully when host RAM protection triggers', async () => {
    const svc = new LocalMeshProviderService();
    vi.spyOn(svc, 'getHostMemoryHealth').mockReturnValue({
      freeRamGB: 0.4,
      totalRamGB: 32,
      ramUsedPct: 98,
      healthy: false,
    });

    const res = await svc.chatLocal([{ role: 'user', content: 'Hello KEY' }]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/RAM protection/i);
    }
  });
});
