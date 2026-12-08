import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import { DomainEvent, RoutingKey, RoutingKeys } from './contracts';
import { EventDelivery, type Subscriber } from './event-delivery';

/** Who reacts to which reservation event: POST <url>/events (event-delivery.ts). */
export const SUBSCRIBERS: Subscriber[] = [
  {
    name: 'room-service',
    urlEnv: 'ROOM_SERVICE_URL',
    eventTypes: [
      RoutingKeys.RESERVATION_CHECKED_IN,
      RoutingKeys.RESERVATION_CHECKED_OUT,
    ],
  },
  {
    name: 'guest-service',
    urlEnv: 'GUEST_SERVICE_URL',
    eventTypes: [RoutingKeys.RESERVATION_CHECKED_OUT],
  },
  {
    name: 'cleaning-service',
    urlEnv: 'CLEANING_SERVICE_URL',
    eventTypes: [RoutingKeys.RESERVATION_CHECKED_OUT],
  },
];

@Injectable()
export class EventsPublisher {
  private readonly delivery = new EventDelivery(SUBSCRIBERS);

  constructor(private readonly cls: ClsService) {}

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

  /** Returns at once: delivery and retries run in the background. */
  publish<T>(eventType: RoutingKey, payload: T): Promise<DomainEvent<T>> {
    const evt = this.build(eventType, payload);
    void this.delivery.dispatch(evt);
    return Promise.resolve(evt);
  }
}
