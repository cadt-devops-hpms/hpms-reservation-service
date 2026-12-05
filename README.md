# hpms-reservation-service

Reservation microservice for the Hotel Property Management System (HPMS). Owns bookings, stay lifecycle (`CONFIRMED -> CHECKED_IN -> CHECKED_OUT` or `CONFIRMED -> CANCELLED`), room availability queries, and database-enforced double-booking prevention via PostgreSQL `btree_gist` exclusion constraints.

## Stack

- Node.js 22
- NestJS 11 + TypeScript
- Prisma 6.x + PostgreSQL 16 (`btree_gist`)
- RabbitMQ 4 (`@golevelup/nestjs-rabbitmq`, topic exchange `hpms.events`)
- Observability: `nestjs-pino` structured JSON logs (`correlationId`), `prom-client` (`/metrics`), `@nestjs/terminus` (`/health`)

## Endpoints (port `3003`)

| Method & Path | Description |
| --- | --- |
| `GET /reservations/availability?roomTypeId=&checkIn=&checkOut=` | List free rooms for a room type and date range |
| `POST /reservations` | Create booking (requires `Idempotency-Key` header; 201 new, 200 replay) |
| `GET /reservations/:id` | Get reservation by ID |
| `POST /reservations/:id/check-in` | Check in (`CONFIRMED` + room `AVAILABLE_CLEAN`) |
| `POST /reservations/:id/check-out` | Check out (`CHECKED_IN`), releases allocation, publishes `reservation.checked_out` |
| `POST /reservations/:id/cancel` | Cancel (`CONFIRMED`), releases allocation, publishes `reservation.cancelled` |
| `GET /reservations/docs` | Swagger UI |
| `GET /health` | Database health check |
| `GET /metrics` | Prometheus metrics |

## Local Development

```bash
cp .env.example .env
npm ci
npx prisma generate
npx prisma migrate deploy
npm run start:dev
```

## Tests

```bash
npm test                     # Unit tests (test/unit)
npm run test:integration     # Overlap constraint integration tests against Postgres (test/integration)
```
