import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import {
  createTraceContextFromHeaders,
  formatTraceparent,
  runWithTraceContext,
} from '../observability/trace-context';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      correlationId?: string;
      traceId?: string;
      spanId?: string;
      traceparent?: string;
    }
  }
}

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const ctx = createTraceContextFromHeaders({
      traceparent: req.headers['traceparent'],
      tracestate: req.headers['tracestate'],
      'x-request-id': req.headers['x-request-id'],
    });
    const traceparent = formatTraceparent(ctx);

    req.correlationId = ctx.correlationId;
    req.traceId = ctx.traceId;
    req.spanId = ctx.spanId;
    req.traceparent = traceparent;

    res.setHeader('X-Request-ID', ctx.correlationId);
    res.setHeader('traceparent', traceparent);
    if (ctx.tracestate) {
      res.setHeader('tracestate', ctx.tracestate);
    }

    runWithTraceContext(ctx, () => next());
  }
}
