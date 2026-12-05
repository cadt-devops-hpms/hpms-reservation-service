import { Channel, ConsumeMessage } from 'amqplib';

export const consumerQueueOptions = (service: string) => ({
  queueOptions: {
    durable: true,
    deadLetterExchange: 'hpms.events.dlx',
    deadLetterRoutingKey: `${service}.dlq`,
  },
  errorHandler: (channel: Channel, msg: ConsumeMessage) => {
    const attempt = Number(msg.properties.headers?.['x-attempt'] ?? 0) + 1;
    if (attempt <= 3) {
      // Back onto OUR queue only (publishing to the exchange would re-deliver to every service)
      channel.sendToQueue(`${service}.q`, msg.content, {
        ...msg.properties,
        headers: { ...msg.properties.headers, 'x-attempt': attempt },
      });
      channel.ack(msg);
    } else {
      channel.nack(msg, false, false); // -> hpms.events.dlx -> <service>.dlq
    }
  },
});
