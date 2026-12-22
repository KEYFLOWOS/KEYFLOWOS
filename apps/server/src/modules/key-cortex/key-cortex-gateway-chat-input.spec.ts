import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Socket } from 'socket.io';
import { KeyCortexGateway } from './key-cortex.gateway';
import type { KeyCortexReasoningService } from './key-cortex-reasoning.service';
import type { KeyCortexApprovalService } from './key-cortex-approval.service';
import type { KeyCortexEventService } from './key-cortex-event.service';
import type { KeyCortexExecutorService } from './key-cortex-executor.service';
import type { KeyCortexWsAuthService } from './key-cortex-ws-auth.service';
import type { KeyCortexSessionService } from './key-cortex-session.service';

interface MockSocket {
  id: string;
  handshake: {
    auth: Record<string, string>;
    headers: Record<string, string>;
    query: Record<string, string>;
  };
  join: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  to: ReturnType<typeof vi.fn>;
}

function makeSocket(id: string): MockSocket {
  return {
    id,
    handshake: {
      auth: { token: 'valid-token', businessId: 'biz-1' },
      headers: {},
      query: { businessId: 'biz-1' },
    },
    join: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
    to: vi.fn(() => ({ emit: vi.fn() })),
  };
}

describe('KeyCortexGateway.handleChat — FU-KEY-WS-TEXT-TYPE', () => {
  let streamReasoning: ReturnType<typeof vi.fn>;
  let chatSessionId: ReturnType<typeof vi.fn>;
  let eventEmit: ReturnType<typeof vi.fn>;
  let gateway: KeyCortexGateway;
  let socket: MockSocket;

  beforeEach(async () => {
    streamReasoning = vi.fn(async function* () {
      yield { type: 'text', content: 'ok', done: false };
    });
    chatSessionId = vi.fn(async () => 'sess-1');
    eventEmit = vi.fn();

    const wsAuth = {
      authenticateSocket: vi.fn(async () => ({ userId: 'u-1', email: null, role: 'USER' })),
      verifyBusinessMembership: vi.fn(async () => true),
    };
    const sessionService = { chatSessionId };

    gateway = new KeyCortexGateway(
      { streamReasoning } as unknown as KeyCortexReasoningService,
      { approveAction: vi.fn(), rejectAction: vi.fn() } as unknown as KeyCortexApprovalService,
      { emit: eventEmit } as unknown as KeyCortexEventService,
      { executeApprovedAction: vi.fn() } as unknown as KeyCortexExecutorService,
      wsAuth as unknown as KeyCortexWsAuthService,
      sessionService as unknown as KeyCortexSessionService,
    );
    (gateway as unknown as { server: { to: ReturnType<typeof vi.fn> } }).server = {
      to: vi.fn(() => ({ emit: vi.fn() })),
    };

    socket = makeSocket('sock-1');
    await gateway.handleConnection(socket as unknown as Socket);
    socket.emit.mockClear();
  });

  it.each<[string, unknown]>([
    ['null payload', null],
    ['undefined payload', undefined],
    ['array payload', ['hi']],
    ['primitive payload', 'hi'],
    ['missing text field', {}],
    ['number text', { text: 42 }],
    ['object text', { text: { nested: 'hi' } }],
    ['array text', { text: ['hi'] }],
    ['boolean text', { text: true }],
    ['null text', { text: null }],
    ['empty string text', { text: '' }],
    ['whitespace-only text', { text: '   \t\n  ' }],
  ])('explicitly refuses %s at entry with key:error before session or reasoning', async (_label, payload) => {
    await gateway.handleChat(
      payload as unknown as Parameters<KeyCortexGateway['handleChat']>[0],
      socket as unknown as Socket,
    );

    expect(socket.emit).toHaveBeenCalledWith(
      'key:error',
      expect.objectContaining({ message: expect.stringMatching(/text/i) }),
    );
    expect(socket.emit).not.toHaveBeenCalledWith('key:status', expect.anything());
    expect(chatSessionId).not.toHaveBeenCalled();
    expect(streamReasoning).not.toHaveBeenCalled();
    expect(eventEmit).not.toHaveBeenCalled();
  });

  it('allows a valid non-empty string text message through to reasoning', async () => {
    await gateway.handleChat({ text: 'Show overdue invoices' }, socket as unknown as Socket);

    expect(socket.emit).not.toHaveBeenCalledWith('key:error', expect.anything());
    expect(chatSessionId).toHaveBeenCalledTimes(1);
    expect(streamReasoning).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Show overdue invoices', userId: 'u-1', businessId: 'biz-1' }),
    );
  });
});
