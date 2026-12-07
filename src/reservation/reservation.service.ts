import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { EventsPublisher } from '../common/events';
import {
  ReservationCancelled,
  ReservationCheckedIn,
  ReservationCheckedOut,
  ReservationConfirmed,
  RoutingKeys,
} from '../common/events/contracts';
import { PrismaService } from '../common/prisma.service';
import { GuestClient } from './clients/guest.client';
import { RoomClient } from './clients/room.client';
import { CreateReservationDto } from './dto/reservation.dto';

const MS_PER_DAY = 86_400_000;

export const todayIso = (): string => new Date().toISOString().slice(0, 10);

export const daysBetween = (start: Date, end: Date): number =>
  Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);

// Raw-query failures arrive as Prisma P2010 with the Postgres code inside.
export const isPgError = (e: any, code: string): boolean =>
  e?.meta?.code === code || String(e?.message ?? '').includes(code);

export const isUniqueOn = (e: any, field: string): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError &&
  e.code === 'P2002' &&
  String(e.meta?.target).includes(field);

@Injectable()
export class ReservationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guests: GuestClient,
    private readonly rooms: RoomClient,
    private readonly events: EventsPublisher,
  ) {}

  async create(dto: CreateReservationDto, idempotencyKey: string) {
    const previous = await this.prisma.reservation.findUnique({
      where: { idempotencyKey },
    });
    if (previous) return { reservation: previous, replayed: true };

    const nights =
      (Date.parse(dto.checkOut) - Date.parse(dto.checkIn)) / MS_PER_DAY;
    if (Number.isNaN(nights) || nights < 1 || nights > 30) {
      throw new UnprocessableEntityException('Stay must be 1 to 30 nights');
    }
    if (dto.checkIn < todayIso()) {
      throw new UnprocessableEntityException('Check-in date is in the past');
    }

    const [, room] = await Promise.all([
      this.guests.get(dto.guestId),
      this.rooms.get(dto.roomId),
    ]);

    // Future dates: today's DIRTY / OCCUPIED does not matter. Only a blocked room does.
    if (room.status === 'OUT_OF_SERVICE') {
      throw new UnprocessableEntityException(
        `Room ${room.roomNumber} is out of service`,
      );
    }

    const rate = new Prisma.Decimal(room.roomType.baseRatePerNight);
    try {
      const reservation = await this.prisma.$transaction(async (tx) => {
        const r = await tx.reservation.create({
          data: {
            reservationCode: `HPMS-${randomBytes(3).toString('hex').toUpperCase()}`,
            guestId: dto.guestId,
            roomId: dto.roomId,
            roomTypeId: room.roomTypeId,
            roomNumber: room.roomNumber,
            checkInDate: new Date(dto.checkIn),
            checkOutDate: new Date(dto.checkOut),
            ratePerNight: rate,
            totalAmount: rate.mul(nights),
            idempotencyKey,
          },
        });
        await tx.$executeRaw`
          INSERT INTO room_allocations (id, room_id, reservation_id, stay_period, status)
          VALUES (${randomUUID()}::uuid, ${dto.roomId}::uuid, ${r.id}::uuid,
                  daterange(${dto.checkIn}::date, ${dto.checkOut}::date, '[)'), 'ACTIVE')`;
        return r;
      });
      await this.events.publish<ReservationConfirmed>(
        RoutingKeys.RESERVATION_CONFIRMED,
        {
          reservationId: reservation.id,
          roomId: reservation.roomId,
          guestId: reservation.guestId,
        },
      );
      return { reservation, replayed: false };
    } catch (e) {
      if (isPgError(e, '23P01')) {
        throw new ConflictException(
          `Room ${room.roomNumber} is already booked for these dates`,
        );
      }
      if (isUniqueOn(e, 'idempotencyKey')) {
        // Same key sent twice at the same moment
        return {
          reservation: await this.prisma.reservation.findUniqueOrThrow({
            where: { idempotencyKey },
          }),
          replayed: true,
        };
      }
      throw e;
    }
  }

  async mustFind(id: string) {
    const r = await this.prisma.reservation.findUnique({ where: { id } });
    if (!r) throw new NotFoundException(`Reservation ${id} not found`);
    return r;
  }

  async checkIn(id: string) {
    const r = await this.mustFind(id);
    if (r.status !== 'CONFIRMED') {
      throw new ConflictException(`Reservation is ${r.status}`);
    }
    const room = await this.rooms.get(r.roomId);
    // The one place where current housekeeping state matters.
    if (room.status !== 'AVAILABLE_CLEAN') {
      throw new ConflictException(
        `Room ${room.roomNumber} is ${room.status}, not ready`,
      );
    }
    const checkedInAt = new Date();
    const updated = await this.prisma.reservation.update({
      where: { id },
      data: { status: 'CHECKED_IN', checkedInAt },
    });
    await this.events.publish<ReservationCheckedIn>(
      RoutingKeys.RESERVATION_CHECKED_IN,
      {
        reservationId: id,
        roomId: r.roomId,
        guestId: r.guestId,
        checkedInAt: checkedInAt.toISOString(),
      },
    );
    return updated;
  }

  async checkOut(id: string) {
    const r = await this.mustFind(id);
    if (r.status !== 'CHECKED_IN') {
      throw new ConflictException(`Reservation is ${r.status}`);
    }
    const checkedOutAt = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE room_allocations SET status = 'RELEASED' WHERE reservation_id = ${id}::uuid AND status = 'ACTIVE'`;
      return tx.reservation.update({
        where: { id },
        data: { status: 'CHECKED_OUT', checkedOutAt },
      });
    });
    await this.events.publish<ReservationCheckedOut>(
      RoutingKeys.RESERVATION_CHECKED_OUT,
      {
        reservationId: id,
        roomId: r.roomId,
        roomNumber: r.roomNumber,
        guestId: r.guestId,
        nightsCount: daysBetween(r.checkInDate, r.checkOutDate),
        totalAmount: Number(r.totalAmount),
        checkedOutAt: checkedOutAt.toISOString(),
      },
    );
    return updated;
  }

  async cancel(id: string) {
    // CONFIRMED only; releases the dates for someone else
    const r = await this.mustFind(id);
    if (r.status !== 'CONFIRMED') {
      throw new ConflictException(`Reservation is ${r.status}`);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE room_allocations SET status = 'RELEASED' WHERE reservation_id = ${id}::uuid AND status = 'ACTIVE'`;
      return tx.reservation.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    });
    await this.events.publish<ReservationCancelled>(
      RoutingKeys.RESERVATION_CANCELLED,
      {
        reservationId: id,
        roomId: r.roomId,
        cancelledAt: new Date().toISOString(),
      },
    );
    return updated;
  }

  async availability(roomTypeId: string, checkIn: string, checkOut: string) {
    const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / MS_PER_DAY;
    if (Number.isNaN(nights) || nights < 1 || nights > 30) {
      throw new UnprocessableEntityException('Stay must be 1 to 30 nights');
    }

    const rooms = (await this.rooms.listByType(roomTypeId)).filter(
      (r) => r.status !== 'OUT_OF_SERVICE',
    );
    if (rooms.length === 0) return [];

    const busy = await this.prisma.$queryRaw<{ room_id: string }[]>`
      SELECT DISTINCT room_id FROM room_allocations
      WHERE status = 'ACTIVE'
        AND stay_period && daterange(${checkIn}::date, ${checkOut}::date, '[)')
        AND room_id = ANY(${rooms.map((r) => r.id)}::uuid[])`;
    const taken = new Set(busy.map((b) => b.room_id));
    return rooms.filter((r) => !taken.has(r.id));
  }
}
