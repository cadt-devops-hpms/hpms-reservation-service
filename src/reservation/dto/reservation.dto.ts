import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class CreateReservationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  guestId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomId!: string;

  @ApiProperty({ example: '2026-12-20' })
  @Matches(ISO_DATE_REGEX, { message: 'checkIn must be YYYY-MM-DD' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-22' })
  @Matches(ISO_DATE_REGEX, { message: 'checkOut must be YYYY-MM-DD' })
  checkOut!: string;
}

export class AvailabilityQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomTypeId!: string;

  @ApiProperty({ example: '2026-12-20' })
  @Matches(ISO_DATE_REGEX, { message: 'checkIn must be YYYY-MM-DD' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-22' })
  @Matches(ISO_DATE_REGEX, { message: 'checkOut must be YYYY-MM-DD' })
  checkOut!: string;
}
