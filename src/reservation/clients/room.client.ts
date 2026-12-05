import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { firstValueFrom } from 'rxjs';

export type RoomStatus =
  'AVAILABLE_CLEAN' | 'OCCUPIED' | 'DIRTY' | 'OUT_OF_SERVICE';

export interface RoomTypeResponse {
  id: string;
  code: string;
  name: string;
  baseRatePerNight: string | number;
  maxOccupancy: number;
}

export interface RoomResponse {
  id: string;
  roomNumber: string;
  floor: number;
  roomTypeId: string;
  status: RoomStatus;
  roomType: RoomTypeResponse;
}

@Injectable()
export class RoomClient {
  constructor(
    private readonly http: HttpService,
    private readonly cls: ClsService,
  ) {}

  async get(id: string): Promise<RoomResponse> {
    try {
      const { data } = await firstValueFrom(
        this.http.get<RoomResponse>(
          `${process.env.ROOM_SERVICE_URL}/rooms/${id}`,
          { headers: { 'x-request-id': this.cls.getId() } },
        ),
      );
      return data;
    } catch (e: any) {
      if (e.response?.status === 404) {
        throw new UnprocessableEntityException(`Room ${id} does not exist`);
      }
      throw new ServiceUnavailableException('room-service is unavailable');
    }
  }

  async listByType(roomTypeId: string): Promise<RoomResponse[]> {
    try {
      const { data } = await firstValueFrom(
        this.http.get<RoomResponse[]>(`${process.env.ROOM_SERVICE_URL}/rooms`, {
          params: { roomTypeId },
          headers: { 'x-request-id': this.cls.getId() },
        }),
      );
      return data;
    } catch {
      throw new ServiceUnavailableException('room-service is unavailable');
    }
  }
}
