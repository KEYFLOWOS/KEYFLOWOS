import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Test } from '@nestjs/testing';
import { ForbiddenException, INestApplication } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import request from 'supertest';
import type { NextFunction, Request, Response } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { PushNotificationModule } from './push-notification.module';
import * as pushControllerModule from './push-notification.controller';
import { PushNotificationService } from './push-notification.service';

const HEADER = 'x-p390-user';

describe('P390 FG-LOGOUT-RELEASES-PUSH-ROWS — user-scoped POST /api/push/unsubscribe without BusinessGuard', () => {
  let app: INestApplication | undefined;
  let unsubscribeOwn: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    unsubscribeOwn = vi.fn(async () => ({ count: 1 }));
  });

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
    vi.restoreAllMocks();
  });

  it('[P390-01] exports PushUserController wired into PushNotificationModule behind AuthGuard only (no BusinessGuard)', () => {
    const PushUserController = (pushControllerModule as Record<string, unknown>).PushUserController as
      | (new (...args: never[]) => unknown)
      | undefined;
    expect(PushUserController, 'PushUserController must be exported from push-notification.controller.ts').toBeDefined();

    const moduleControllers = Reflect.getMetadata('controllers', PushNotificationModule) as unknown[] | undefined;
    expect(moduleControllers).toContain(PushUserController);
    expect(moduleControllers).toContain(pushControllerModule.PushNotificationController);

    const classGuards = (Reflect.getMetadata(GUARDS_METADATA, PushUserController!) as unknown[]) ?? [];
    const methodGuards =
      (Reflect.getMetadata(
        GUARDS_METADATA,
        PushUserController!.prototype as object,
        'unsubscribe',
      ) as unknown[]) ?? [];
    const allGuards = [...classGuards, ...methodGuards];
    expect(allGuards).toContain(AuthGuard);
    expect(allGuards).not.toContain(BusinessGuard);
  });

  it('[P390-02] real HTTP POST /api/push/unsubscribe succeeds for a removed member (no business membership), uses caller userId only, and rejects unauthenticated/blank requests', async () => {
    const PushUserController = (pushControllerModule as Record<string, unknown>).PushUserController as
      | (new (...args: never[]) => unknown)
      | undefined;
    expect(PushUserController).toBeDefined();

    const mod = await Test.createTestingModule({
      controllers: [PushUserController!, pushControllerModule.PushNotificationController],
      providers: [{ provide: PushNotificationService, useValue: { unsubscribeOwn } }],
    })
      // Prove BusinessGuard would deny (403) if it were attached to PushUserController
      .overrideGuard(BusinessGuard)
      .useValue({
        canActivate: () => {
          throw new ForbiddenException('Not a member of this business');
        },
      })
      .overrideGuard(RateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = mod.createNestApplication();
    app.use((req: Request & { user?: { id: string } }, _res: Response, next: NextFunction) => {
      const uid = req.header(HEADER);
      if (uid) req.user = { id: uid };
      next();
    });
    await app.init();

    const endpoint = 'https://fcm.googleapis.com/fcm/send/p390-device-token';

    // 1. Removed member is blocked on business-scoped route (403 from BusinessGuard)
    await request(app.getHttpServer())
      .post('/api/businesses/biz_removed/push/unsubscribe')
      .set(HEADER, 'user_removed')
      .send({ endpoint })
      .expect(403);
    expect(unsubscribeOwn).not.toHaveBeenCalled();

    // 2. Removed member CAN release their own device on user-scoped POST /api/push/unsubscribe
    //    and a spoofed body.userId is completely ignored (tenancy preserved).
    const okRes = await request(app.getHttpServer())
      .post('/api/push/unsubscribe')
      .set(HEADER, 'user_removed')
      .send({ endpoint, userId: 'user_victim' })
      .expect(201);
    expect(okRes.body).toEqual({ count: 1 });
    expect(unsubscribeOwn).toHaveBeenCalledTimes(1);
    expect(unsubscribeOwn).toHaveBeenCalledWith('user_removed', endpoint);

    // 3. Unauthenticated caller gets 401 from AuthGuard
    await request(app.getHttpServer())
      .post('/api/push/unsubscribe')
      .send({ endpoint })
      .expect(401);

    // 4. Missing or blank endpoint gets 400
    await request(app.getHttpServer())
      .post('/api/push/unsubscribe')
      .set(HEADER, 'user_removed')
      .send({ endpoint: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/push/unsubscribe')
      .set(HEADER, 'user_removed')
      .send({})
      .expect(400);

    expect(unsubscribeOwn).toHaveBeenCalledTimes(1);
  });
});
