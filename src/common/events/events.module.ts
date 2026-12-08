import { Global, Module } from '@nestjs/common';
import { EventsPublisher } from './events.publisher';

/** Provides EventsPublisher: events go to the other services over HTTP (POST /events). */
@Global()
@Module({
  providers: [EventsPublisher],
  exports: [EventsPublisher],
})
export class EventsModule {}
