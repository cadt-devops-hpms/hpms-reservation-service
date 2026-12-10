# hpms-reservation-service

Reservation microservice for the Hotel Property Management System (HPMS). Owns bookings, stay lifecycle (`CONFIRMED -> CHECKED_IN -> CHECKED_OUT` or `CONFIRMED -> CANCELLED`), room availability queries, and database-enforced double-booking prevention via PostgreSQL `btree_gist` exclusion constraints.

## Live deployment

Deployed on [Render](https://render.com) (free plan, Singapore) with its own [Neon](https://neon.tech) PostgreSQL database.

| | URL |
|---|---|
| API | https://hpms-reservation-service.onrender.com/reservations |
| Swagger UI (docs) | https://hpms-reservation-service.onrender.com/reservations/docs |
| OpenAPI JSON | https://hpms-reservation-service.onrender.com/reservations/docs-json |
| Health | https://hpms-reservation-service.onrender.com/health |

Free Render services sleep after 15 idle minutes, so the first request can take about a minute. Writes (`POST`, `PATCH`) need the `X-Api-Key` header.

## Stack

- Node.js 22
- NestJS 11 + TypeScript
- Prisma 6.x + PostgreSQL 16 (`btree_gist`)
- Events: sent over HTTP to the services that react (`POST /events`, see below)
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

## Events

After the database commit, `EventsPublisher` sends each event as `POST <service URL>/events`
(`src/common/events/event-delivery.ts`):

| Event | Sent to |
| --- | --- |
| `reservation.checked_in` | room-service (room becomes `OCCUPIED`) |
| `reservation.checked_out` | room-service (`DIRTY`), cleaning-service (cleaning task), guest-service (points) |

- **No waiting:** delivery runs in the background, so check-in and check-out answer at once.
- **Order:** each receiver gets its events one at a time, in the order they happened.
- **Retries:** a network error, timeout (`REST_TIMEOUT_MS`, default 10 s) or 5xx is retried, 3 attempts in all.
  A final failure is logged as `Event delivery failed; giving up` and counted in
  `hpms_event_deliveries_total{outcome="failed"}`. Receivers ignore duplicates, so retries are safe.
- **Lost events (known gap):** events are kept in memory, so a restart before delivery loses them.
  The guide's transactional outbox would close this gap.
- `reservation.confirmed` and `reservation.cancelled` have no receiver.

## Local Development

Start the rest of the stack (Postgres, guest, room and cleaning services) from `../hpms-infra` with the dev compose file first. Then:

```bash
cp .env.example .env   # then put in the real passwords from ../hpms-infra/.env and use
                       # localhost for every host (DB, guest :3001, room :3002, cleaning :3004)
npm ci
npx prisma generate
npm run start:dev
```

The app loads `.env` at startup (`src/load-env.ts`); real environment variables win over it, and containers never see it. Migrations run when the Docker container starts, so `prisma migrate deploy` is only needed against a fresh database. If the Docker `reservation-service` container is running, it already holds port 3003: stop it (`docker stop hpms-reservation-service-1`) or set another `PORT` in `.env`.

## Tests

The integration tests insert rows, so they run against their own Postgres (`reservation-postgres` on `127.0.0.1:5436`, from this repo's `docker-compose.yml`), never the stack's `reservation_db`. Jest loads `.env` (`test/setup-env.ts`) and swaps `DATABASE_URL` for `TEST_DATABASE_URL`; the suite refuses to run if it ends up connected to any other database.

```bash
docker compose up -d --wait  # once: creates reservation_db + reservation_db_test
env DATABASE_URL=postgresql://reservation_user:<password>@localhost:5436/reservation_db_test npx prisma migrate deploy
npm test                     # Unit tests (test/unit)
npm run test:integration     # Overlap constraint integration tests (test/integration)
```

`POSTGRES_PASSWORD` and `TEST_DATABASE_URL` in `.env` must use the same password (`openssl rand -hex 16`).
