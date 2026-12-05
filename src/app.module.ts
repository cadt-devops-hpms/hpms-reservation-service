import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { ClsModule } from 'nestjs-cls';
import { LoggerModule } from 'nestjs-pino';
import { PrismaModule } from './common/prisma.module';
import { HealthController } from './common/health.controller';
import { MetricsController, MetricsMiddleware } from './common/metrics';
import { EventsModule } from './common/events';
import { ReservationModule } from './reservation/reservation.module';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        genReqId: (req) => req.headers['x-request-id'] as string,
        customAttributeKeys: {
          reqId: 'correlationId',
          responseTime: 'durationMs',
        },
        base: { service: process.env.SERVICE_NAME || 'reservation-service' },
        formatters: { level: (label) => ({ level: label }) },
        redact: [
          'req.headers.authorization',
          'req.headers["x-api-key"]',
          '*.passportOrIdNumber',
        ],
        autoLogging: {
          ignore: (req) => ['/health', '/metrics'].includes(req.url ?? ''),
        },
      },
    }),
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req) => req.headers['x-request-id'] as string,
      },
    }),
    TerminusModule,
    PrismaModule,
    EventsModule,
    ReservationModule,
  ],
  controllers: [HealthController, MetricsController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(MetricsMiddleware).forRoutes('*');
  }
}
