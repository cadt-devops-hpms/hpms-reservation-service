import {
  Controller,
  Get,
  Injectable,
  NestMiddleware,
  Req,
  Res,
} from '@nestjs/common';
import {
  Counter,
  Histogram,
  collectDefaultMetrics,
  register,
} from 'prom-client';
import { metricsAllowed } from './api-key.guard';

collectDefaultMetrics(); // process_cpu_seconds_total, nodejs_heap_size_used_bytes, ...

const labelNames = ['method', 'route', 'status_code'] as const;

const httpRequests = new Counter({
  name: 'http_requests_total',
  help: 'HTTP requests',
  labelNames,
});

const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP latency',
  labelNames,
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

@Injectable()
export class MetricsMiddleware implements NestMiddleware {
  use(req: any, res: any, next: () => void) {
    if (req.originalUrl === '/metrics' || req.originalUrl === '/health') {
      return next();
    }
    const end = httpDuration.startTimer();
    res.on('finish', () => {
      // '/reservations/:id', never '/reservations/3f2a...' (one time series per UUID would flood Prometheus)
      const labels = {
        method: req.method,
        route: req.route?.path ?? 'unmatched',
        status_code: String(res.statusCode),
      };
      httpRequests.inc(labels);
      end(labels);
    });
    next();
  }
}

@Controller('metrics')
export class MetricsController {
  @Get()
  async metrics(@Req() req: any, @Res() res: any) {
    if (!metricsAllowed(req.headers.authorization)) {
      res
        .status(401)
        .json({ statusCode: 401, message: 'Missing or invalid metrics token' });
      return;
    }
    res.set('Content-Type', register.contentType);
    res.send(await register.metrics());
  }
}
