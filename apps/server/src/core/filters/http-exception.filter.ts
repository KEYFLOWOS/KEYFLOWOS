import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { MulterError } from 'multer';
import { errorRegistry } from '../observability/error-registry';
import { routePatternOf } from '../interceptors/logging.interceptor';
import { safeBoundaryRefusalMessage } from '../../modules/key-autonomy/action-boundary/action-envelope';

interface MulterErrorMapping {
  readonly statusCode: number;
  readonly error: string;
  readonly message: string;
}

const MULTER_CLIENT_ERRORS: Readonly<Record<string, MulterErrorMapping>> = {
  LIMIT_PART_COUNT: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Too many parts',
  },
  LIMIT_FILE_SIZE: {
    statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
    error: 'Payload Too Large',
    message: 'File too large',
  },
  LIMIT_FILE_COUNT: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Too many files',
  },
  LIMIT_FIELD_KEY: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Field name too long',
  },
  LIMIT_FIELD_VALUE: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Field value too long',
  },
  LIMIT_FIELD_COUNT: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Too many fields',
  },
  LIMIT_UNEXPECTED_FILE: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Unexpected file field',
  },
  MISSING_FIELD_NAME: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Field name missing',
  },
  LIMIT_FIELD_NESTING: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Field name nesting too deep',
  },
  LIMIT_FIELD_ARRAY_INDEX: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Field name array index too large',
  },
  INVALID_FIELD_NAME: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'Invalid field name',
  },
  STREAM_DESTROYED: {
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: 'File stream was destroyed',
  },
};

function resolveMulterClientError(exception: unknown): MulterErrorMapping | undefined {
  if (!(exception instanceof MulterError)) {
    return undefined;
  }
  if (!Object.prototype.hasOwnProperty.call(MULTER_CLIENT_ERRORS, exception.code)) {
    return undefined;
  }
  return MULTER_CLIENT_ERRORS[exception.code];
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  private static readonly STATUS_CODE_MAP: Record<number, string> = {
    [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
    [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
    [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
    [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
    [HttpStatus.CONFLICT]: 'CONFLICT',
    [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
    [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
    [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMIT_EXCEEDED',
    [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
  };

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const correlationId = (request as any).correlationId as string | undefined;

    let statusCode: number;
    let message: string | string[];
    let error: string;
    let code: string | undefined;
    let details: Record<string, unknown> = {};

    const multerClientError = resolveMulterClientError(exception);

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = exception.name;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, unknown>;
        message = (resp.message as string | string[]) || exception.message;
        error = (resp.error as string) || exception.name;
        if (resp.code) {
          code = resp.code as string;
        }
        // Preserve any additional structured fields (e.g. missingPillars,
        // genomeIntegrity) so clients can render actionable error UI.
        const reserved = new Set(['statusCode', 'code', 'message', 'error', 'timestamp', 'path', 'correlationId']);
        details = Object.fromEntries(Object.entries(resp).filter(([key]) => !reserved.has(key)));
      } else {
        message = exception.message;
        error = exception.name;
      }
    } else if (multerClientError) {
      statusCode = multerClientError.statusCode;
      message = multerClientError.message;
      error = multerClientError.error;
    } else if (
      exception instanceof Error &&
      exception.name === 'ActionNotClearedError' &&
      typeof (exception as { code?: unknown }).code === 'string'
    ) {
      const boundaryErr = exception as Error & { code: string; actionId?: string | null; disposition?: string };
      statusCode = HttpStatus.FORBIDDEN;
      message = safeBoundaryRefusalMessage(boundaryErr.code);
      error = 'Forbidden';
      code = boundaryErr.code;
      details = {
        ...(boundaryErr.actionId ? { actionId: boundaryErr.actionId } : {}),
        ...(boundaryErr.disposition ? { disposition: boundaryErr.disposition } : {}),
      };
    } else {
      statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'Internal server error';
      error = 'Internal Server Error';
      // The route PATTERN, never request.url: a URL carries credentials (link
      // tokens, webhook secrets, OAuth codes) in its path or query (V1-83).
      // An error thrown before routing (in middleware) names '<unrouted>'.
      const route = routePatternOf(request);
      this.logger.error(
        `Unhandled exception on ${request.method} ${route} [${correlationId ?? '-'}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      // Only the 500 branch is recorded. A 401 or a 422 is the API working;
      // recording those would bury the handful of entries that mean something
      // under thousands that do not.
      //
      // Labelled by route pattern, so /crm/contacts/:id cannot become one
      // distinct entry per contact id and evict the rest of the history.
      errorRegistry.record('http', `${request.method} ${route}`, exception);
    }

    if (response.headersSent || response.writableEnded) {
      return;
    }

    if (!code) {
      code = GlobalHttpExceptionFilter.STATUS_CODE_MAP[statusCode] || 'UNKNOWN_ERROR';
    }

    const body: Record<string, unknown> = {
      statusCode,
      code,
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.url,
      correlationId: correlationId ?? undefined,
    };
    if (Object.keys(details).length > 0) {
      body.details = details;
    }

    response.status(statusCode).json(body);
  }
}
