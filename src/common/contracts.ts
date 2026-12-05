export interface DomainEvent<T> {
  eventId: string; // UUID v4, the consumer dedupe key
  eventType: string; // = routing key, e.g. 'reservation.checked_out'
  correlationId: string; // the x-request-id of the HTTP request that caused it
  occurredAt: string; // ISO 8601 UTC, used by room-service to drop stale events
  producer: string; // 'reservation-service'
  version: 1; // bump on a breaking payload change
  payload: T;
}

export interface ReservationConfirmed {
  reservationId: string;
  roomId: string;
  guestId: string;
}

export interface ReservationCheckedIn {
  reservationId: string;
  roomId: string;
  guestId: string;
  checkedInAt: Date | string;
}

export interface ReservationCheckedOut {
  reservationId: string;
  roomId: string;
  roomNumber: string;
  guestId: string;
  nightsCount: number;
  totalAmount: number;
  checkedOutAt: Date | string;
}

export interface ReservationCancelled {
  reservationId: string;
  roomId: string;
  cancelledAt: Date | string;
}
