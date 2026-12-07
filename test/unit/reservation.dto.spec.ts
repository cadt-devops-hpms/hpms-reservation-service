import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  AvailabilityQueryDto,
  CreateReservationDto,
  isCalendarDate,
} from '../../src/reservation/dto/reservation.dto';

const GUEST_ID = '30000000-0000-4000-8000-000000000001';
const ROOM_ID = '20000000-0000-4000-8000-000000000101';
const ROOM_TYPE_ID = '10000000-0000-4000-8000-000000000001';

const errorFields = async (cls: any, body: object) => {
  const errors = await validate(plainToInstance(cls, body) as object);
  return errors.map((e) => e.property);
};

describe('isCalendarDate', () => {
  it.each([
    ['2027-01-10', true],
    ['2027-12-31', true],
    ['2028-02-29', true], // leap year
    ['2027-02-29', false], // not a leap year
    ['2027-02-30', false],
    ['2027-04-31', false],
    ['2027-13-01', false],
    ['2027-00-10', false],
    ['2027-01-00', false],
    ['2027-1-10', false],
    ['2027-01-10T00:00:00Z', false], // date only, no time part
    ['not-a-date', false],
    ['', false],
  ])('%s -> %s', (value, ok) => {
    expect(isCalendarDate(value)).toBe(ok);
  });

  it('rejects non-string values', () => {
    expect(isCalendarDate(20270110)).toBe(false);
    expect(isCalendarDate(undefined)).toBe(false);
    expect(isCalendarDate(null)).toBe(false);
  });
});

describe('CreateReservationDto', () => {
  const valid = {
    guestId: GUEST_ID,
    roomId: ROOM_ID,
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
  };

  it('accepts a valid body', async () => {
    expect(await errorFields(CreateReservationDto, valid)).toEqual([]);
  });

  it('rejects an impossible check-in date', async () => {
    expect(
      await errorFields(CreateReservationDto, {
        ...valid,
        checkIn: '2027-02-30',
      }),
    ).toEqual(['checkIn']);
  });

  it('rejects an impossible check-out date with a clear message', async () => {
    const errors = await validate(
      plainToInstance(CreateReservationDto, {
        ...valid,
        checkOut: '2027-04-31',
      }),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('checkOut');
    expect(Object.values(errors[0].constraints ?? {})).toEqual([
      'checkOut must be a valid date in YYYY-MM-DD format',
    ]);
  });

  it('rejects missing dates', async () => {
    const { checkIn: _checkIn, checkOut: _checkOut, ...rest } = valid;
    expect((await errorFields(CreateReservationDto, rest)).sort()).toEqual([
      'checkIn',
      'checkOut',
    ]);
  });
});

describe('AvailabilityQueryDto', () => {
  const valid = {
    roomTypeId: ROOM_TYPE_ID,
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
  };

  it('accepts a valid query', async () => {
    expect(await errorFields(AvailabilityQueryDto, valid)).toEqual([]);
  });

  it('rejects impossible dates', async () => {
    expect(
      (
        await errorFields(AvailabilityQueryDto, {
          ...valid,
          checkIn: '2027-02-29',
          checkOut: '2027-02-31',
        })
      ).sort(),
    ).toEqual(['checkIn', 'checkOut']);
  });
});
