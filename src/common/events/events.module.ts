import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { Global, Module } from '@nestjs/common';
import { DlqTopology } from './dlq.topology';
import { EventsPublisher } from './events.publisher';

@Global()
@Module({
  imports: [
    RabbitMQModule.forRoot({
      uri: process.env.RABBITMQ_URL || 'amqp://hpms:change-me@localhost:5672',
      exchanges: [
        { name: 'hpms.events', type: 'topic', options: { durable: true } },
        { name: 'hpms.events.dlx', type: 'direct', options: { durable: true } },
      ],
      connectionInitOptions: { wait: true, timeout: 30000 },
    }),
  ],
  providers: [EventsPublisher, DlqTopology],
  exports: [EventsPublisher, RabbitMQModule],
})
export class EventsModule {}
