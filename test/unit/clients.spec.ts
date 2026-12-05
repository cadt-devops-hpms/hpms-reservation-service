import {
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { GuestClient } from '../../src/reservation/clients/guest.client';
import { RoomClient } from '../../src/reservation/clients/room.client';

describe('REST clients error mapping and correlationId forwarding', () => {
  const cls = { getId: jest.fn().mockReturnValue('corr-123') } as any;

  beforeAll(() => {
    process.env.GUEST_SERVICE_URL = 'http://guest-service:3001';
    process.env.ROOM_SERVICE_URL = 'http://room-service:3002';
  });

  describe('GuestClient', () => {
    it('forwards x-request-id header and returns guest data', async () => {
      const http = {
        get: jest
          .fn()
          .mockReturnValue(of({ data: { id: 'g1', fullName: 'Sok Dara' } })),
      } as any;
      const client = new GuestClient(http, cls);

      const guest = await client.get('g1');

      expect(guest.id).toBe('g1');
      expect(http.get).toHaveBeenCalledWith(
        'http://guest-service:3001/guests/g1',
        {
          headers: { 'x-request-id': 'corr-123' },
        },
      );
    });

    it('maps 404 to 422 UnprocessableEntityException', async () => {
      const http = {
        get: jest
          .fn()
          .mockReturnValue(throwError(() => ({ response: { status: 404 } }))),
      } as any;
      const client = new GuestClient(http, cls);

      await expect(client.get('missing')).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('maps network/5xx errors to 503 ServiceUnavailableException', async () => {
      const http = {
        get: jest
          .fn()
          .mockReturnValue(throwError(() => new Error('ECONNREFUSED'))),
      } as any;
      const client = new GuestClient(http, cls);

      await expect(client.get('g1')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('RoomClient', () => {
    it('maps 404 on get() to 422 UnprocessableEntityException', async () => {
      const http = {
        get: jest
          .fn()
          .mockReturnValue(throwError(() => ({ response: { status: 404 } }))),
      } as any;
      const client = new RoomClient(http, cls);

      await expect(client.get('missing')).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('maps errors on listByType() to 503 ServiceUnavailableException', async () => {
      const http = {
        get: jest.fn().mockReturnValue(throwError(() => new Error('timeout'))),
      } as any;
      const client = new RoomClient(http, cls);

      await expect(client.listByType('rt1')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });
});
