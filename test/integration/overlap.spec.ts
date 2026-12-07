import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

// These tests insert rows: refuse to run against anything but the test database.
beforeAll(async () => {
  const [{ db }] = await prisma.$queryRaw<
    { db: string }[]
  >`SELECT current_database() AS db`;
  const expected = process.env.TEST_DATABASE_URL
    ? new URL(process.env.TEST_DATABASE_URL).pathname.slice(1)
    : undefined;
  if (expected && db !== expected) {
    throw new Error(
      `Integration tests connected to "${db}", expected "${expected}"`,
    );
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

const book = (roomId: string, checkIn: string, checkOut: string) =>
  prisma.$transaction(
    async (tx) => {
      const r = await tx.reservation.create({
        data: {
          reservationCode: `HPMS-${randomUUID().slice(0, 6).toUpperCase()}`,
          guestId: randomUUID(),
          roomId,
          roomTypeId: randomUUID(),
          roomNumber: '101',
          checkInDate: new Date(checkIn),
          checkOutDate: new Date(checkOut),
          ratePerNight: 50,
          totalAmount: 100,
          idempotencyKey: randomUUID(),
        },
      });
      await tx.$executeRaw`
        INSERT INTO room_allocations (id, room_id, reservation_id, stay_period, status)
        VALUES (${randomUUID()}::uuid, ${roomId}::uuid, ${r.id}::uuid,
                daterange(${checkIn}::date, ${checkOut}::date, '[)'), 'ACTIVE')`;
      return r;
    },
    { maxWait: 10_000 },
  );

describe('room_allocations btree_gist overlap constraint', () => {
  it('rejects an overlapping stay in the same room', async () => {
    const room = randomUUID();
    await book(room, '2027-01-10', '2027-01-12');
    await expect(book(room, '2027-01-11', '2027-01-13')).rejects.toThrow(
      /23P01|no_overlap/,
    );
  });

  it('allows back-to-back stays', async () => {
    const room = randomUUID();
    await book(room, '2027-01-10', '2027-01-12');
    await expect(book(room, '2027-01-12', '2027-01-14')).resolves.toBeDefined();
  });

  it('allows re-booking after an allocation is RELEASED', async () => {
    const room = randomUUID();
    const first = await book(room, '2027-03-10', '2027-03-12');
    await prisma.$executeRaw`
      UPDATE room_allocations SET status = 'RELEASED'
      WHERE reservation_id = ${first.id}::uuid AND status = 'ACTIVE'`;
    await expect(book(room, '2027-03-10', '2027-03-12')).resolves.toBeDefined();
  });

  it('lets exactly 1 of 10 concurrent bookings win', async () => {
    const room = randomUUID();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => book(room, '2027-02-01', '2027-02-03')),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(9);
  });
});
