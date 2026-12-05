import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AvailabilityQueryDto,
  CreateReservationDto,
} from './dto/reservation.dto';
import { ReservationService } from './reservation.service';

@ApiTags('reservations')
@ApiSecurity('x-api-key')
@Controller('reservations')
export class ReservationController {
  constructor(private readonly reservations: ReservationService) {}

  @Get('availability')
  @ApiOperation({
    summary: 'Find available rooms for a room type and date range',
  })
  availability(@Query() query: AvailabilityQueryDto) {
    return this.reservations.availability(
      query.roomTypeId,
      query.checkIn,
      query.checkOut,
    );
  }

  @Post()
  @ApiOperation({ summary: 'Create a reservation (requires Idempotency-Key)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async create(
    @Body() dto: CreateReservationDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!idempotencyKey || !idempotencyKey.trim()) {
      throw new BadRequestException('Missing Idempotency-Key header');
    }
    const { reservation, replayed } = await this.reservations.create(
      dto,
      idempotencyKey.trim(),
    );
    if (replayed) {
      res.status(HttpStatus.OK);
      res.setHeader('Idempotent-Replayed', 'true');
    } else {
      res.status(HttpStatus.CREATED);
    }
    return reservation;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a reservation by ID' })
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reservations.mustFind(id);
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check in a CONFIRMED reservation' })
  checkIn(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reservations.checkIn(id);
  }

  @Post(':id/check-out')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check out a CHECKED_IN reservation' })
  checkOut(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reservations.checkOut(id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a CONFIRMED reservation' })
  cancel(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reservations.cancel(id);
  }
}
