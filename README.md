# Car Rentals: AWS Serverless Solutions for Modern Mobility

[![CI](https://github.com/praveenaluru2256/Car-Rentals-AWS-Serverless-Solutions-for-Modern-Mobility/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/praveenaluru2256/Car-Rentals-AWS-Serverless-Solutions-for-Modern-Mobility/actions/workflows/ci.yml)

A car rental booking API built with Node.js, Express, MongoDB and Stripe, and packaged for AWS ECS Fargate.

**Praveen Aluru**

> **View only.** © 2026 Praveen Aluru. You are welcome to read this project, but please do not copy or reuse it without
> permission. See [LICENSE](LICENSE), which also covers the original team's share of the work.

It began as a three-person graduate project at the University of Central Missouri in 2023. In December 2026 I went
back to it and rebuilt the parts that would not survive real use: the booking and payment flow, security, tests and
deployment.

## The problem

Renting out a car by the hour sounds simple until two people want the same car at the same time, or a payment goes
through and the reply gets lost. The system has to answer three questions correctly every time:

1. Is this car free for these hours?
2. What does it cost?
3. Did we get paid exactly once?

When I ran the original code, five simultaneous requests for one slot produced five bookings and five charges. This
version produces one of each, and a test sends 20 at once to keep it that way.

## What changed

| Area | Original project | Now |
|---|---|---|
| Double booking | No availability check; the customer was charged first | One atomic database update checks and holds the slot before any charge |
| Price | Sent by the browser and trusted | Calculated on the server; a mismatch is rejected |
| Lost payment replies | No booking was saved, even if the card was charged | Booking stays pending and a scheduled job settles it with Stripe |
| Passwords | Stored and returned as plain text | bcrypt hashes, never returned |
| Access | Every endpoint was open; anyone could register as admin | Access tokens, with admin rights checked on every request |
| Input | Saved as received; login could be bypassed | Every request is validated |
| Secrets | Stripe key in the source | Environment variables, Secrets Manager on AWS |
| Tests | None | 44 tests, including concurrency tests against a real MongoDB |
| Infrastructure | Created by hand in the AWS console | CloudFormation templates that follow the original diagram |

The full before-and-after, with the original diagram and screenshots, is in
[docs/original-project.md](docs/original-project.md).

## Architecture

```mermaid
flowchart LR
    user([Customer or admin]) -->|HTTPS| alb[Application Load Balancer]
    subgraph vpc [AWS VPC]
        alb --> api
        subgraph private [Private subnets, two zones]
            api[API tasks on ECS Fargate<br/>2 to 6, scaled on CPU]
            job[Reconcile task<br/>every 10 minutes]
        end
    end
    api --> db[(MongoDB)]
    job --> db
    api --> stripe[Stripe]
    job --> stripe
    api --> logs[CloudWatch logs and alarms]
    secrets[Secrets Manager] -.-> api
```

### How a booking works

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as API
    participant D as MongoDB
    participant S as Stripe
    C->>A: Book car, time slot, card token
    A->>A: Validate and calculate the price
    A->>D: Save booking as pending
    A->>D: Hold the slot, only if nothing overlaps
    alt Slot already taken
        A-->>C: 409, nothing charged
    else Slot held
        A->>S: Charge, with a key tied to the booking
        alt Paid
            A->>D: Mark confirmed
            A-->>C: 201 confirmed
        else Card declined
            A->>D: Cancel and release the slot
            A-->>C: 402
        else No clear answer
            A-->>C: 503, booking stays pending
            Note over A,S: The reconcile job asks Stripe, then confirms or cancels
        end
    end
```

The reasons behind these choices are in [docs/architecture.md](docs/architecture.md).

## Technology

Node.js 22, Express 5, MongoDB with Mongoose, Stripe, Zod, JSON Web Tokens, bcrypt, Pino, Docker, GitHub Actions, and
AWS (ECS Fargate, ECR, Application Load Balancer, VPC, Secrets Manager, EventBridge Scheduler, CloudWatch,
CloudFormation).

## Run it locally

You need Node.js 22 or later and either Docker or a local MongoDB. No Stripe account is needed, because local runs use
fake payments.

1. Start MongoDB: `docker compose up -d mongo`
2. Install: `npm ci`
3. Create the settings file: `cp .env.example .env`, then set `JWT_SECRET` (the file shows how to generate one)
4. Add sample cars: `npm run seed`
5. Create an admin: `ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=choose-a-password npm run create-admin`
6. Start: `npm run dev`

The API is now at `http://localhost:8000`. To run everything in containers instead, use `docker compose up --build`.

`npm run reconcile` runs the payment check by hand. On AWS it is scheduled.

### Try a booking

```bash
API=http://localhost:8000

curl -s $API/api/users/register -H 'Content-Type: application/json' \
  -d '{"username":"Sam","email":"sam@example.com","password":"correct-horse"}'

TOKEN=$(curl -s $API/api/users/login -H 'Content-Type: application/json' \
  -d '{"email":"sam@example.com","password":"correct-horse"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')

CAR=$(curl -s $API/api/cars/getallcars | node -pe 'JSON.parse(require("fs").readFileSync(0))[0]._id')

curl -s $API/api/bookings/bookcar -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" \
  -d "{\"car\":\"$CAR\",\"token\":{\"id\":\"tok_visa\"},
       \"bookedTimeSlots\":{\"from\":\"2030-03-01T10:00:00Z\",\"to\":\"2030-03-01T12:00:00Z\"}}"
```

```json
{
  "message": "Your booking is successful",
  "booking": { "status": "confirmed", "totalMins": 120, "totalAmount": 24, "currency": "usd", "...": "..." }
}
```

Run the last command again and you get `409 SLOT_UNAVAILABLE`. Every endpoint is listed in [docs/api.md](docs/api.md).

## Tests

```bash
npm run lint
npm test                # needs MongoDB on localhost:27017, or set TEST_MONGODB_URI
npm run test:coverage   # fails below 90% of lines or 80% of branches
```

The integration tests run the real app against a real MongoDB and replace only the payment provider. The Stripe code
is tested separately: the real Stripe SDK talks to a local server that checks what is sent.

## Deploy to AWS

[docs/deployment.md](docs/deployment.md) has the steps, the cost warning and the teardown. The templates pass
`cfn-lint`, but I have not deployed this version to AWS yet.

## Project structure

```text
src/
  server.js        start-up and clean shutdown
  app.js           builds the Express app from its dependencies
  config/          checks environment variables at start-up
  routes/          paths, access rules and input schemas
  controllers/     HTTP in, HTTP out
  services/        business rules: bookings, cars, users, pricing, payments
  models/          MongoDB schemas and indexes
  middleware/      authentication, validation, errors
scripts/           create an admin, add sample cars, reconcile payments
infra/             CloudFormation templates
docs/              architecture, API, deployment and project history
test/              unit and integration tests
```

The [first commit](https://github.com/praveenaluru2256/Car-Rentals-AWS-Serverless-Solutions-for-Modern-Mobility/commit/c3528e6c5c66631e0f6f7535113e40823ffdd700) is
the code as we submitted it, with the Stripe key removed. Files were moved with `git mv`, so their history is intact.

## Limitations and next steps

- This is the API only. The original web interface was not in the files I still have.
- Customers cannot cancel a confirmed booking yet. That needs a refund policy first.
- Cards that need an extra bank check (3-D Secure) are declined. Supporting them needs a web interface.
- The login limit is counted per task, so with several tasks the real limit is higher. A shared store would fix that.
- The CloudWatch alarms show in the AWS console but do not email anyone yet.
- The Stripe code has not been run against Stripe's own test environment.
