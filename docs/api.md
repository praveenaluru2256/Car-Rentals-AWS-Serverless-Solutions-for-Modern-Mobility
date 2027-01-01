# API

Requests and replies are JSON. Send the login token as `Authorization: Bearer <token>`.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/users/register` | Public | `username`, `email`, `password` (8+ characters), optional `phone` |
| `POST /api/users/login` | Public | `email`, `password`; returns `token`, `expiresIn` and `user` |
| `GET /api/cars/getallcars` | Public | All cars, or only free ones with `?from=...&to=...` |
| `POST /api/cars/addcar` | Admin | `name`, `image`, `capacity`, `fuelType`, `rentPerHour` |
| `PUT /api/cars/editcar` | Admin | The same fields plus `_id` |
| `POST /api/cars/deletecar` | Admin | `carid` |
| `POST /api/bookings/bookcar` | Customer | See below |
| `GET /api/bookings/mybookings` | Customer | Own bookings; `?page=1&limit=20` |
| `GET /api/bookings/getallbookings` | Admin | All bookings; `?page=1&limit=20` |
| `GET /health/live`, `GET /health/ready` | Public | Process is running; database is connected |
| `GET /hello` | Public | Original test endpoint |

`mybookings`, the availability filter and the health checks are new. The rest are original paths. The original also
answered under `/booking/api/...` and `/editcar/api/...`, and those still work.

## Book a car

| Field | Required | Notes |
|---|---|---|
| `car` | Yes | Car id |
| `bookedTimeSlots.from`, `.to` | Yes | ISO 8601 with an offset, such as `2030-03-01T10:00:00Z`; up to 90 days |
| `token.id` | Yes | Card token from Stripe |
| `token.email` | No | Receipt address; defaults to the account email |
| `driverRequired`, `address` | No | |
| `totalAmount` | No | The price shown to the customer. If it differs from the server's price, nothing is charged |

An optional `Idempotency-Key` header (8 to 255 characters) makes the request safe to repeat.

With fake payments, `tok_chargeDeclined` simulates a declined card and `tok_timeout` a lost reply.

## Errors

```json
{ "error": { "code": "SLOT_UNAVAILABLE", "message": "The car is already booked for that time", "requestId": "..." } }
```

| Status | Codes |
|---|---|
| 400 | `VALIDATION_FAILED`, `BAD_REQUEST` |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 402 | `PAYMENT_DECLINED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND`, `CAR_NOT_FOUND` |
| 409 | `SLOT_UNAVAILABLE`, `PRICE_CHANGED`, `BOOKING_IN_PROGRESS`, `BOOKING_EXPIRED`, `IDEMPOTENCY_KEY_REUSED`, `CAR_HAS_BOOKINGS`, `EMAIL_TAKEN` |
| 429 | `TOO_MANY_ATTEMPTS` |
| 500 | `INTERNAL_ERROR`: unexpected failure; quote the `requestId` when looking it up in the logs |
| 502 | `PAYMENT_PROVIDER_ERROR`: nothing was charged |
| 503 | `PAYMENT_UNCONFIRMED`: do not pay again; the booking will be settled automatically |
