import { ApiProperty } from '@nestjs/swagger';
import {
  IsUUID,
  ValidateBy,
  ValidationOptions,
  buildMessage,
  isISO8601,
} from 'class-validator';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// The regex alone accepts impossible dates such as 2027-02-30, which JS's Date.parse
// silently rolls over and Postgres rejects with a 500. strict ISO 8601 checks the calendar.
export const isCalendarDate = (value: unknown): boolean =>
  typeof value === 'string' &&
  ISO_DATE_REGEX.test(value) &&
  isISO8601(value, { strict: true });

export const IsCalendarDate = (validationOptions?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'isCalendarDate',
      validator: {
        validate: isCalendarDate,
        defaultMessage: buildMessage(
          (eachPrefix) =>
            `${eachPrefix}$property must be a valid date in YYYY-MM-DD format`,
          validationOptions,
        ),
      },
    },
    validationOptions,
  );

export class CreateReservationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  guestId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-20' })
  @IsCalendarDate()
  checkIn!: string;

  @ApiProperty({ format: 'date', example: '2026-12-22' })
  @IsCalendarDate()
  checkOut!: string;
}

export class AvailabilityQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomTypeId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-20' })
  @IsCalendarDate()
  checkIn!: string;

  @ApiProperty({ format: 'date', example: '2026-12-22' })
  @IsCalendarDate()
  checkOut!: string;
}
