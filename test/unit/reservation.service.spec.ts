import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ReservationService } from '../../src/reservation/reservation.service';

const futureDate = (daysAhead: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
};

describe('ReservationService', () => {
  let service: ReservationService;
  let prisma: any;
  let guests: any;
  let rooms: any;
  let events: any;

  const sampleRoom = {
    id: '20000000-0000-4000-8000-000000000101',
    roomNumber: '101',
    floor: 1,
    roomTypeId: '10000000-0000-4000-8000-000000000001',
    status: 'AVAILABLE_CLEAN',
    roomType: {
      id: '10000000-0000-4000-8000-000000000001',
      code: 'STD',
      name: 'Standard',
      baseRatePerNight: '45.00',
      maxOccupancy: 2,
    },
  };

  const sampleReservation = {
    id: '40000000-0000-4000-8000-000000000001',
    reservationCode: 'HPMS-ABC123',
    guestId: '30000000-0000-4000-8000-000000000001',
    roomId: sampleRoom.id,
    roomTypeId: sampleRoom.roomTypeId,
    roomNumber: '101',
    checkInDate: new Date('2027-05-10'),
    checkOutDate: new Date('2027-05-12'),
    status: 'CONFIRMED',
    ratePerNight: new Prisma.Decimal('45.00'),
    totalAmount: new Prisma.Decimal('90.00'),
    idempotencyKey: 'idem-1',
    checkedInAt: null,
    checkedOutAt: null,
  };

  beforeEach(() => {
    prisma = {
      reservation: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn(),
      $transaction: jest.fn((cb: any) => cb(prisma)),
    };
    guests = {
      get: jest.fn().mockResolvedValue({ id: sampleReservation.guestId }),
    };
    rooms = {
      get: jest.fn().mockResolvedValue(sampleRoom),
      listByType: jest.fn().mockResolvedValue([sampleRoom]),
    };
    events = { publish: jest.fn().mockResolvedValue(undefined) };
    service = new ReservationService(prisma, guests, rooms, events);
  });

  describe('create', () => {
    it('replays existing booking when Idempotency-Key already exists', async () => {
      prisma.reservation.findUnique.mockResolvedValue(sampleReservation);

      const res = await service.create(
        {
          guestId: sampleReservation.guestId,
          roomId: sampleRoom.id,
          checkIn: futureDate(10),
          checkOut: futureDate(12),
        },
        'idem-1',
      );

      expect(res).toEqual({ reservation: sampleReservation, replayed: true });
      expect(guests.get).not.toHaveBeenCalled();
      expect(events.publish).not.toHaveBeenCalled();
    });

    it('rejects stays shorter than 1 night or longer than 30 nights with 422', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          {
            guestId: sampleReservation.guestId,
            roomId: sampleRoom.id,
            checkIn: futureDate(10),
            checkOut: futureDate(10),
          },
          'idem-0',
        ),
      ).rejects.toThrow(UnprocessableEntityException);

      await expect(
        service.create(
          {
            guestId: sampleReservation.guestId,
            roomId: sampleRoom.id,
            checkIn: futureDate(10),
            checkOut: futureDate(41),
          },
          'idem-31',
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('rejects past check-in dates with 422', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          {
            guestId: sampleReservation.guestId,
            roomId: sampleRoom.id,
            checkIn: '2020-01-01',
            checkOut: '2020-01-03',
          },
          'idem-past',
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('rejects OUT_OF_SERVICE room with 422', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);
      rooms.get.mockResolvedValue({ ...sampleRoom, status: 'OUT_OF_SERVICE' });

      await expect(
        service.create(
          {
            guestId: sampleReservation.guestId,
            roomId: sampleRoom.id,
            checkIn: futureDate(5),
            checkOut: futureDate(7),
          },
          'idem-oos',
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('allows booking a currently DIRTY or OCCUPIED room for future dates', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);
      rooms.get.mockResolvedValue({ ...sampleRoom, status: 'DIRTY' });
      prisma.reservation.create.mockResolvedValue(sampleReservation);
      prisma.$executeRaw.mockResolvedValue(1);

      const res = await service.create(
        {
          guestId: sampleReservation.guestId,
          roomId: sampleRoom.id,
          checkIn: futureDate(5),
          checkOut: futureDate(7),
        },
        'idem-dirty',
      );

      expect(res.replayed).toBe(false);
      expect(events.publish).toHaveBeenCalledWith('reservation.confirmed', {
        reservationId: sampleReservation.id,
        roomId: sampleReservation.roomId,
        guestId: sampleReservation.guestId,
      });
    });

    it('maps Postgres exclusion violation 23P01 to 409 Conflict', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);
      prisma.reservation.create.mockResolvedValue(sampleReservation);
      prisma.$executeRaw.mockRejectedValue({
        meta: { code: '23P01' },
        message:
          'conflicting key value violates exclusion constraint "room_allocations_no_overlap"',
      });

      await expect(
        service.create(
          {
            guestId: sampleReservation.guestId,
            roomId: sampleRoom.id,
            checkIn: futureDate(5),
            checkOut: futureDate(7),
          },
          'idem-overlap',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('treats concurrent duplicate Idempotency-Key P2002 as replay', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);
      const p2002 = new Prisma.PrismaClientKnownRequestError('Unique failed', {
        code: 'P2002',
        clientVersion: '6.6.0',
        meta: { target: ['idempotencyKey'] },
      });
      prisma.reservation.create.mockRejectedValue(p2002);
      prisma.reservation.findUniqueOrThrow.mockResolvedValue(sampleReservation);

      const res = await service.create(
        {
          guestId: sampleReservation.guestId,
          roomId: sampleRoom.id,
          checkIn: futureDate(5),
          checkOut: futureDate(7),
        },
        'idem-race',
      );

      expect(res).toEqual({ reservation: sampleReservation, replayed: true });
    });
  });

  describe('checkIn', () => {
    it('throws 404 when reservation does not exist', async () => {
      prisma.reservation.findUnique.mockResolvedValue(null);
      await expect(service.checkIn('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each(['CHECKED_IN', 'CHECKED_OUT', 'CANCELLED'])(
      'rejects check-in when reservation is %s',
      async (status) => {
        prisma.reservation.findUnique.mockResolvedValue({
          ...sampleReservation,
          status,
        });
        await expect(service.checkIn(sampleReservation.id)).rejects.toThrow(
          ConflictException,
        );
      },
    );

    it.each(['DIRTY', 'OCCUPIED', 'OUT_OF_SERVICE'])(
      'rejects check-in when room status is %s',
      async (roomStatus) => {
        prisma.reservation.findUnique.mockResolvedValue(sampleReservation);
        rooms.get.mockResolvedValue({ ...sampleRoom, status: roomStatus });

        await expect(service.checkIn(sampleReservation.id)).rejects.toThrow(
          ConflictException,
        );
      },
    );

    it('checks in CONFIRMED reservation when room is AVAILABLE_CLEAN and publishes event', async () => {
      const checkedInAt = new Date();
      prisma.reservation.findUnique.mockResolvedValue(sampleReservation);
      prisma.reservation.update.mockResolvedValue({
        ...sampleReservation,
        status: 'CHECKED_IN',
        checkedInAt,
      });

      const updated = await service.checkIn(sampleReservation.id);

      expect(updated.status).toBe('CHECKED_IN');
      // The event carries the same instant that was stored, as an ISO string
      const stored = prisma.reservation.update.mock.calls[0][0].data
        .checkedInAt as Date;
      expect(events.publish).toHaveBeenCalledWith('reservation.checked_in', {
        reservationId: sampleReservation.id,
        roomId: sampleReservation.roomId,
        guestId: sampleReservation.guestId,
        checkedInAt: stored.toISOString(),
      });
    });
  });

  describe('checkOut', () => {
    it.each(['CONFIRMED', 'CHECKED_OUT', 'CANCELLED'])(
      'rejects check-out when reservation is %s',
      async (status) => {
        prisma.reservation.findUnique.mockResolvedValue({
          ...sampleReservation,
          status,
        });
        await expect(service.checkOut(sampleReservation.id)).rejects.toThrow(
          ConflictException,
        );
      },
    );

    it('checks out CHECKED_IN reservation, releases allocation, and publishes event', async () => {
      const checkedOutAt = new Date();
      prisma.reservation.findUnique.mockResolvedValue({
        ...sampleReservation,
        status: 'CHECKED_IN',
      });
      prisma.$executeRaw.mockResolvedValue(1);
      prisma.reservation.update.mockResolvedValue({
        ...sampleReservation,
        status: 'CHECKED_OUT',
        checkedOutAt,
      });

      const updated = await service.checkOut(sampleReservation.id);

      expect(updated.status).toBe('CHECKED_OUT');
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      const stored = prisma.reservation.update.mock.calls[0][0].data
        .checkedOutAt as Date;
      expect(events.publish).toHaveBeenCalledWith('reservation.checked_out', {
        reservationId: sampleReservation.id,
        roomId: sampleReservation.roomId,
        roomNumber: '101',
        guestId: sampleReservation.guestId,
        nightsCount: 2,
        totalAmount: 90,
        checkedOutAt: stored.toISOString(),
      });
    });
  });

  describe('cancel', () => {
    it.each(['CHECKED_IN', 'CHECKED_OUT', 'CANCELLED'])(
      'rejects cancel when reservation is %s',
      async (status) => {
        prisma.reservation.findUnique.mockResolvedValue({
          ...sampleReservation,
          status,
        });
        await expect(service.cancel(sampleReservation.id)).rejects.toThrow(
          ConflictException,
        );
      },
    );

    it('cancels CONFIRMED reservation, releases allocation, and publishes event', async () => {
      prisma.reservation.findUnique.mockResolvedValue(sampleReservation);
      prisma.$executeRaw.mockResolvedValue(1);
      prisma.reservation.update.mockResolvedValue({
        ...sampleReservation,
        status: 'CANCELLED',
      });

      const updated = await service.cancel(sampleReservation.id);

      expect(updated.status).toBe('CANCELLED');
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(events.publish).toHaveBeenCalledWith(
        'reservation.cancelled',
        expect.objectContaining({
          reservationId: sampleReservation.id,
          roomId: sampleReservation.roomId,
          cancelledAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
        }),
      );
    });
  });

  describe('availability', () => {
    it('rejects invalid date ranges with 422', async () => {
      await expect(
        service.availability(sampleRoom.roomTypeId, '2027-05-12', '2027-05-10'),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('excludes OUT_OF_SERVICE and busy rooms', async () => {
      const room102 = {
        ...sampleRoom,
        id: '20000000-0000-4000-8000-000000000102',
        roomNumber: '102',
      };
      const room103 = {
        ...sampleRoom,
        id: '20000000-0000-4000-8000-000000000103',
        roomNumber: '103',
        status: 'OUT_OF_SERVICE',
      };
      rooms.listByType.mockResolvedValue([sampleRoom, room102, room103]);
      prisma.$queryRaw.mockResolvedValue([{ room_id: sampleRoom.id }]);

      const free = await service.availability(
        sampleRoom.roomTypeId,
        '2027-05-10',
        '2027-05-12',
      );

      expect(free).toEqual([room102]);
    });
  });
});
