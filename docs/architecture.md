# Architecture and decisions

The API is one Node.js service. Requests pass through four layers, and each has one job:

| Layer | Job |
|---|---|
| `routes` | Path, access rule and input schema |
| `controllers` | Turn a valid request into a service call and a reply |
| `services` | Business rules; no HTTP code |
| `models` | MongoDB schemas and indexes |

`app.js` receives its configuration, logger and payment provider as arguments. That is why the tests can run the real
app and swap only the payments.

## Decisions

### Keep time slots inside the car document

The original stored `bookedTimeSlots` on the car. That looked like something to normalise, but it turned out to be the
simplest way to prevent double bookings. MongoDB updates a single document atomically, so one `findOneAndUpdate` can
say "add this slot, but only if no existing slot overlaps". Two rival requests cannot both match.

A separate collection would need a transaction, and so a replica set, to give the same guarantee. The cost is that the
array grows, so finished rentals are removed each time the car is booked. The booking records keep the full history.

### Hold first, then charge

The original charged the card and then saved the booking. Now the slot is held first, so nobody pays for a car they
cannot have. A booking is `pending`, `confirmed` or `cancelled`, and only a pending booking can change.

### Treat "no answer" differently from "no"

If Stripe declines a card, no money moved and the slot is released. If the request times out, the customer may have
been charged. Releasing the slot would be wrong, and so would charging again, so the booking stays pending.

`scripts/reconcile.js` runs every 10 minutes and looks at bookings that have been pending for over 15 minutes. It asks
Stripe whether a payment exists for that booking, then confirms or cancels it. If a payment still arrives after that,
it is refunded.

### Two kinds of repeat protection

- The charge uses a key made from the booking id, so a network retry cannot charge twice.
- A client can send an `Idempotency-Key` header. Repeating the request returns the first booking, which covers double
  clicks and lost replies.

### Look up the user on every request

Tokens hold only the user id. Reading the user each time costs one indexed query, and it means that removing someone's
admin rights works immediately.

### Keep MongoDB

The coursework report describes Amazon RDS, but the code has always used MongoDB through Mongoose. Moving to a
relational database would have been a rewrite with no problem to solve, so I kept it.

### One service, not microservices or Lambda

The report also describes microservices, Lambda and API Gateway. The code was one Express app, and for three small
resources that is still the right size.

### Retire cars instead of deleting them

Deleting a car used to leave its past bookings pointing at nothing. Cars are now marked as deleted and hidden, and a
car with an upcoming booking cannot be deleted.

### Keep the original paths

Paths such as `/api/cars/getallcars` are not how I would name them today, but they are the original contract. The
replies did change: they are now JSON objects, and errors have a stable `code`.

## Known gap

If the process stops in the moment between cancelling a booking and releasing its slot, that slot stays blocked until
its end time. No money is involved, and closing the gap needs a transaction.
