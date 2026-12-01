import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { isObservable, type Observable } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CrmController } from './crm.controller';
import { CrmCommunicationService } from './crm-communication.service';

/**
 * V1-AR-ACCESS-1 (D-373): the conversation stream
 * (SSE businesses/:businessId/contacts/:contactId/conversations/stream) applies
 * the record-visibility rule every other contact read applies
 * (assertVisibleContact; V1-63) before it opens, and runs the stream's cleanup
 * when the client goes away.
 *
 *   CSV-01 RED-BEFORE  a contact the member may not open: the handler refuses before it subscribes
 *   CSV-02             a visible contact: the handler subscribes and answers an Observable
 *   CSV-03 RED-BEFORE  when the client goes away (unsubscribe), the stream is removed from the service
 */

function communicationService() {
  const service = Object.create(CrmCommunicationService.prototype) as CrmCommunicationService;
  Object.assign(service as object, {
    streams: new Map(),
    logger: { warn: vi.fn(), log: vi.fn(), error: vi.fn(), debug: vi.fn() },
  });
  return service;
}

function controllerWith(communication: CrmCommunicationService, visible: boolean) {
  const controller = Object.create(CrmController.prototype) as CrmController;
  const assertVisibleContact = vi.fn(async () => {
    if (!visible) throw new NotFoundException('Contact not found');
    return { actorUserId: 'u1', access: {} };
  });
  Object.assign(controller as object, { communication, assertVisibleContact });
  return { controller, assertVisibleContact };
}

const req = { user: { id: 'u1' } };

type StreamHandler = (b: string, c: string, r: typeof req) => Promise<Observable<unknown>> | Observable<unknown>;

describe('V1-AR-ACCESS-1: the conversation stream applies contact visibility and cleans up (C-6)', () => {
  it('CSV-01 RED-BEFORE: a contact the member may not open is refused before any subscription', async () => {
    const communication = communicationService();
    const subscribe = vi.spyOn(communication, 'subscribe');
    const { controller, assertVisibleContact } = controllerWith(communication, false);
    const handler = (controller as unknown as { conversationStream: StreamHandler }).conversationStream.bind(controller);
    await expect(Promise.resolve().then(() => handler('biz-1', 'contact-hidden', req))).rejects.toBeInstanceOf(NotFoundException);
    expect(assertVisibleContact).toHaveBeenCalledWith('biz-1', 'contact-hidden', req);
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('CSV-02: a visible contact gets an Observable stream', async () => {
    const communication = communicationService();
    const { controller } = controllerWith(communication, true);
    const handler = (controller as unknown as { conversationStream: StreamHandler }).conversationStream.bind(controller);
    const stream = await handler('biz-1', 'contact-1', req);
    expect(isObservable(stream)).toBe(true);
  });

  it('CSV-03 RED-BEFORE: when the client goes away the stream is removed from the service', async () => {
    const communication = communicationService();
    const { controller } = controllerWith(communication, true);
    const handler = (controller as unknown as { conversationStream: StreamHandler }).conversationStream.bind(controller);
    const stream = await handler('biz-1', 'contact-1', req);
    const streams = (communication as unknown as { streams: Map<string, Set<unknown>> }).streams;
    const subscription = stream.subscribe(() => undefined);
    expect(streams.get('biz-1:contact-1')?.size).toBe(1);
    subscription.unsubscribe();
    expect(streams.has('biz-1:contact-1')).toBe(false);
  });
});
