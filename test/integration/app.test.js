const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const { Car, startHarness } = require("../helpers/harness");

let h;
before(async () => (h = await startHarness()));
after(() => h.stop());

test("keeps the original paths, including the ones the UI used from nested pages", async () => {
  assert.equal((await h.api.get("/hello")).text, "Hello!");
  for (const base of ["/api/cars/", "/booking/api/cars/", "/editcar/api/cars/"]) {
    assert.equal((await h.api.get(`${base}getallcars`)).status, 200);
  }
  for (const base of ["/api/bookings/", "/booking/api/bookings/"]) {
    assert.equal((await h.api.get(`${base}getallbookings`)).status, 401);
  }
});

test("allows only the configured browser origins", async () => {
  const allowed = await h.api.get("/hello").set("Origin", "https://app.example.com");
  const other = await h.api.get("/hello").set("Origin", "https://evil.example");
  assert.equal(allowed.headers["access-control-allow-origin"], "https://app.example.com");
  assert.equal(other.headers["access-control-allow-origin"], undefined);
});

test("returns structured errors and hides internal ones", async (t) => {
  const missing = await h.api.get("/nope");
  assert.equal(missing.body.error.code, "NOT_FOUND");
  const badJson = await h.api.post("/api/users/login").set("Content-Type", "application/json").send("{oops");
  assert.equal(badJson.status, 400);

  t.mock.method(Car, "find", () => {
    throw new Error("secret database detail");
  });
  const broken = await h.api.get("/api/cars/getallcars");
  assert.equal(broken.status, 500);
  assert.ok(broken.body.error.requestId);
  assert.doesNotMatch(broken.text, /secret/);
});

test("readiness follows the database, liveness does not", async () => {
  assert.equal((await h.api.get("/health/ready")).status, 200);
  await mongoose.disconnect();
  assert.equal((await h.api.get("/health/ready")).status, 503);
  assert.equal((await h.api.get("/health/live")).status, 200);
  await mongoose.connect(h.config.MONGODB_URI);
});
