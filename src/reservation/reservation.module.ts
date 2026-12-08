import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { GuestClient } from './clients/guest.client';
import { RoomClient } from './clients/room.client';
import { ReservationController } from './reservation.controller';
import { ReservationService } from './reservation.service';

@Module({
  imports: [
    HttpModule.register({
      // Render's free services sleep and take ~1 min to wake, so the timeout is configurable.
      timeout: Number(process.env.REST_TIMEOUT_MS ?? 3000),
    }),
  ],
  controllers: [ReservationController],
  providers: [GuestClient, RoomClient, ReservationService],
})
export class ReservationModule {}
