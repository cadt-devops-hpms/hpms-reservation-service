import './load-env'; // first: later imports read process.env at load time
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // Runs before every other middleware: logs, metrics, REST clients and errors all share this id.
  app.use((req: any, res: any, next: () => void) => {
    const id = (req.headers['x-request-id'] as string) || randomUUID();
    req.headers['x-request-id'] = id;
    res.setHeader('x-request-id', id);
    next();
  });

  const logger = app.get(Logger);
  app.useLogger(logger);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter(logger));

  // Swagger under the service's own route prefix so Caddy routes it: /reservations/docs
  const serviceName = process.env.SERVICE_NAME || 'reservation-service';
  const docsPrefix = process.env.DOCS_PREFIX || 'reservations';
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle(serviceName)
      .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' })
      .build(),
  );
  SwaggerModule.setup(`${docsPrefix}/docs`, app, doc);

  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 3003));
}

bootstrap();
