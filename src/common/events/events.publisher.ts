import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import { DomainEvent, RoutingKey } from './contracts';

@Injectable()
export class EventsPublisher {
  constructor(
    private readonly amqp: AmqpConnection,
    private readonly cls: ClsService,
  ) {}

  build<T>(eventType: RoutingKey, payload: T): DomainEvent<T> {
    const correlationId =
      (this.cls.isActive() && this.cls.getId()) || randomUUID();
    return {
      eventId: randomUUID(),
      eventType,
      correlationId,
      occurredAt: new Date().toISOString(),
      producer: process.env.SERVICE_NAME || 'reservation-service',
      version: 1,
      payload,
    };
  }

  async publish<T>(eventType: RoutingKey, payload: T): Promise<DomainEvent<T>> {
    const evt = this.build(eventType, payload);
    await this.amqp.publish('hpms.events', eventType, evt, {
      persistent: true,
      messageId: evt.eventId,
      contentType: 'application/json',
    });
    return evt;
  }
}
