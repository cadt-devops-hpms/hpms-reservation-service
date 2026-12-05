import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';

@Injectable()
export class DlqTopology implements OnApplicationBootstrap {
  constructor(private readonly amqp: AmqpConnection) {}

  async onApplicationBootstrap() {
    const serviceName = process.env.SERVICE_NAME || 'reservation-service';
    const dlq = `${serviceName}.dlq`;
    await this.amqp.channel.assertQueue(dlq, { durable: true });
    await this.amqp.channel.bindQueue(dlq, 'hpms.events.dlx', dlq);
  }
}
