import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { firstValueFrom } from 'rxjs';

export interface GuestResponse {
  id: string;
  fullName: string;
  email: string;
  tier?: string;
  loyaltyPointsBalance?: number;
}

@Injectable()
export class GuestClient {
  constructor(
    private readonly http: HttpService,
    private readonly cls: ClsService,
  ) {}

  async get(id: string): Promise<GuestResponse> {
    try {
      const { data } = await firstValueFrom(
        this.http.get<GuestResponse>(
          `${process.env.GUEST_SERVICE_URL}/guests/${id}`,
          { headers: { 'x-request-id': this.cls.getId() } },
        ),
      );
      return data;
    } catch (e: any) {
      if (e.response?.status === 404) {
        throw new UnprocessableEntityException(`Guest ${id} does not exist`);
      }
      throw new ServiceUnavailableException('guest-service is unavailable');
    }
  }
}
