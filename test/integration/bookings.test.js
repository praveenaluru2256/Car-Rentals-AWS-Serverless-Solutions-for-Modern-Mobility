const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const { Booking, Car, newCar, slot, startHarness } = require("../helpers/harness");
const { createBookingService } = require("../../src/services/bookingService");

let h;
let admin;
let alice;
let bob;
let car;
let service;

before(async () => {
  h = await startHarness();
  admin = await h.signIn("admin@example.com", true);
  alice = await h.signIn("alice@example.com");
  bob = await h.signIn("bob@example.com");
  service = createBookingService(h);
});
after(() => h.stop());
beforeEach(async () => {
  await Promise.all([Booking.deleteMany({}), Car.deleteMany({})]);
  h.payments.payments.clear();
  h.payments.refunds.length = 0;
  car = await newCar();
});

const book = (who, fields = {}, headers = {}) =>
  h.api.post("/api/bookings/bookcar").set({ ...who, ...headers })
    .send({ token: { id: "tok_visa" }, car: car.id, bookedTimeSlots: slot(0), ...fields });
const slotCount = async () => (await Car.findById(car.id)).bookedTimeSlots.length;
const charges = () => [...h.payments.payments.values()];

test("books a car at the server's price", async () => {
  const reply = await book(alice, { driverRequired: true, address: "1 Main St" });
  assert.equal(reply.status, 201);
  const { booking } = reply.body;
  assert.equal(booking.status, "confirmed");
  assert.equal(booking.totalMins, 120);
  assert.equal(booking.totalAmount, 50); // 2 h x (20 car + 5 driver)
  assert.equal(charges()[0].amountMinor, 5000);
  assert.ok(booking.transactionId);
});

test("20 simultaneous requests for one slot give one booking and one charge", async () => {
  const replies = await Promise.all(Array.from({ length: 20 }, (_, i) => book(i % 2 ? alice : bob)));
  assert.equal(replies.filter((r) => r.status === 201).length, 1);
  assert.equal(replies.filter((r) => r.body.error?.code === "SLOT_UNAVAILABLE").length, 19);
  assert.equal(charges().length, 1);
  assert.equal(await Booking.countDocuments(), 1);
  assert.equal(await slotCount(), 1);
});

test("refuses every kind of overlap and allows back-to-back rentals", async () => {
  assert.equal((await book(alice, { bookedTimeSlots: slot(4, 4) })).status, 201);
  for (const taken of [slot(3, 2), slot(7, 2), slot(5, 1), slot(3, 6), slot(4, 4)]) {
    assert.equal((await book(bob, { bookedTimeSlots: taken })).status, 409);
  }
  for (const free of [slot(2, 2), slot(8, 2)]) {
    assert.equal((await book(bob, { bookedTimeSlots: free })).status, 201);
  }
});

test("rejects a tampered price without charging", async () => {
  const reply = await book(alice, { totalAmount: 0.01 });
  assert.equal(reply.status, 409);
  assert.equal(reply.body.error.code, "PRICE_CHANGED");
  assert.equal(reply.body.error.details.totalAmount, 40);
  assert.equal(charges().length, 0);
  assert.equal((await book(alice, { totalAmount: 40 })).status, 201);
});

test("a declined card releases the slot", async () => {
  const reply = await book(alice, { token: { id: "tok_chargeDeclined" } });
  assert.equal(reply.status, 402);
  assert.equal(await slotCount(), 0);
  assert.equal((await book(bob)).status, 201);
});

test("an unknown payment result keeps the slot until reconciliation confirms it", async () => {
  const reply = await book(alice, { token: { id: "tok_timeout" } });
  assert.equal(reply.status, 503);
  assert.equal(reply.body.error.code, "PAYMENT_UNCONFIRMED");
  assert.equal((await book(bob)).status, 409);

  assert.deepEqual(await service.reconcile(), { confirmed: 0, cancelled: 0, skipped: 0, failed: 0 });
  assert.equal((await service.reconcile({ olderThanMs: -1000 })).confirmed, 1);
  const booking = await Booking.findById(reply.body.error.details.bookingId);
  assert.equal(booking.status, "confirmed");
  assert.ok(booking.transactionId);
  assert.equal(await slotCount(), 1);
});

test("reconciliation cancels an abandoned booking that was never paid", async () => {
  const { body } = await book(alice, { token: { id: "tok_timeout" } });
  h.payments.payments.clear();
  assert.equal((await service.reconcile({ olderThanMs: -1000 })).cancelled, 1);
  assert.equal((await Booking.findById(body.error.details.bookingId)).status, "cancelled");
  assert.equal(await slotCount(), 0);
});

test("a payment that lands after the booking expired is refunded", async () => {
  const charge = h.payments.charge;
  h.payments.charge = async (payment) => {
    await service.reconcile({ olderThanMs: -1000 }); // finds no payment yet, so it cancels
    return charge(payment);
  };
  const reply = await book(alice);
  h.payments.charge = charge;
  assert.equal(reply.body.error.code, "BOOKING_EXPIRED");
  assert.equal(h.payments.refunds.length, 1);
  assert.equal(await slotCount(), 0);
});

test("repeating a request with the same Idempotency-Key returns the same booking", async () => {
  const key = { "Idempotency-Key": "attempt-0001" };
  const first = await book(alice, {}, key);
  const second = await book(alice, {}, key);
  assert.equal(second.status, 201);
  assert.equal(second.body.booking._id, first.body.booking._id);
  assert.equal(charges().length, 1);

  const different = await book(alice, { bookedTimeSlots: slot(10) }, key);
  assert.equal(different.body.error.code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal((await book(bob, { bookedTimeSlots: slot(10) }, key)).status, 201); // keys are per user
});

test("simultaneous requests with one Idempotency-Key charge once", async () => {
  const replies = await Promise.all([1, 2, 3, 4].map(() => book(alice, {}, { "Idempotency-Key": "attempt-0002" })));
  assert.ok(replies.every((r) => r.status === 201 || r.body.error.code === "BOOKING_IN_PROGRESS"));
  assert.equal(charges().length, 1);
});

test("validates the time slot and the car", async () => {
  const { from, to } = slot(0);
  const past = { from: new Date(Date.now() - 7_200_000).toISOString(), to };
  for (const bad of [{ from: to, to: from }, past, { from: "2027-01-01 10:00", to }, { from, to: slot(24 * 120).to }]) {
    assert.equal((await book(alice, { bookedTimeSlots: bad })).status, 400);
  }
  assert.equal((await book(alice, { car: "a".repeat(24) })).status, 404);
  assert.equal((await book({})).status, 401);
});

test("finished rentals are removed from the car's slot list", async () => {
  const past = new Date(Date.now() - 86_400_000);
  const old = { from: past, to: new Date(past.getTime() + 3_600_000), booking: car._id };
  await Car.updateOne({ _id: car.id }, { $push: { bookedTimeSlots: old } });
  await book(alice);
  assert.equal(await slotCount(), 1);
});

test("customers see their own bookings and admins see all, in pages", async () => {
  await book(alice);
  await book(bob, { bookedTimeSlots: slot(4) });
  const mine = await h.api.get("/api/bookings/mybookings").set(alice);
  assert.equal(mine.body.total, 1);
  assert.equal(mine.body.items[0].car.name, "Sedan");

  assert.equal((await h.api.get("/api/bookings/getallbookings").set(alice)).status, 403);
  const all = await h.api.get("/api/bookings/getallbookings?limit=1&page=2").set(admin);
  assert.equal(all.body.total, 2);
  assert.equal(all.body.items.length, 1);
  assert.equal(all.body.items[0].user.email, "alice@example.com");
  assert.doesNotMatch(all.text, /password/i);
});
