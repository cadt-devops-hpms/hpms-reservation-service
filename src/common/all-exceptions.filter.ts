import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { Logger } from 'nestjs-pino';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') throw exception;
    const req = host.switchToHttp().getRequest();
    const res = host.switchToHttp().getResponse();
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const raw =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error' };
    const body = typeof raw === 'string' ? { message: raw } : (raw as object);
    const correlationId = req.headers['x-request-id'];

    if (status >= 500) {
      this.logger.error(
        { err: exception, correlationId, path: req.url },
        'Request failed',
      );
    } else {
      this.logger.warn(
        {
          correlationId,
          path: req.url,
          statusCode: status,
          reason: (body as any).message,
        },
        'Request rejected',
      );
    }

    res.status(status).json({
      statusCode: status,
      ...body,
      correlationId,
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }
}
