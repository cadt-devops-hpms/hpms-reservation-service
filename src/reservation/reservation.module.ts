import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { GuestClient } from './clients/guest.client';
import { RoomClient } from './clients/room.client';
import { ReservationController } from './reservation.controller';
import { ReservationService } from './reservation.service';

@Module({
  imports: [HttpModule.register({ timeout: 3000 })],
  controllers: [ReservationController],
  providers: [GuestClient, RoomClient, ReservationService],
})
export class ReservationModule {}
