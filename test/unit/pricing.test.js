const assert = require("node:assert/strict");
const test = require("node:test");
const { quote } = require("../../src/services/pricingService");

const at = (minutes) => new Date(minutes * 60_000);

test("charges the hourly rate by the minute", () => {
  assert.deepEqual(quote({ from: at(0), to: at(90), rentPerHour: 20 }), {
    totalMins: 90,
    amountMinor: 3000,
    totalAmount: 30,
  });
});

test("adds the driver rate only when a driver is requested", () => {
  const rental = { from: at(0), to: at(120), rentPerHour: 20, driverRatePerHour: 5 };
  assert.equal(quote(rental).totalAmount, 40);
  assert.equal(quote({ ...rental, driverRequired: true }).totalAmount, 50);
});

test("rounds part-minutes up and amounts to whole cents", () => {
  assert.equal(quote({ from: at(0), to: at(59.5), rentPerHour: 20 }).totalMins, 60);
  assert.equal(quote({ from: at(0), to: at(60), rentPerHour: 1.005 }).amountMinor, 101);
});
