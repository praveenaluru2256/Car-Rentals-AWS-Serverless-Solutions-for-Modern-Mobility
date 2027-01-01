const assert = require("node:assert/strict");
const test = require("node:test");
const { loadConfig } = require("../../src/config");

const valid = { MONGODB_URI: "mongodb://localhost/x", JWT_SECRET: "x".repeat(32), PAYMENT_PROVIDER: "fake" };

test("applies defaults and parses lists", () => {
  const config = loadConfig({ ...valid, CORS_ORIGINS: "https://a.example, https://b.example" });
  assert.equal(config.PORT, 8000);
  assert.deepEqual(config.CORS_ORIGINS, ["https://a.example", "https://b.example"]);
});

test("reports every problem in one error", () => {
  assert.throws(() => loadConfig({ MONGODB_URI: "nope", JWT_SECRET: "short" }), (error) => {
    assert.match(error.message, /MONGODB_URI/);
    assert.match(error.message, /JWT_SECRET/);
    return true;
  });
});

test("needs a Stripe key when Stripe is the provider", () => {
  assert.throws(() => loadConfig({ ...valid, PAYMENT_PROVIDER: "stripe" }), /STRIPE_SECRET_KEY/);
});

test("refuses fake payments in production", () => {
  assert.throws(() => loadConfig({ ...valid, NODE_ENV: "production" }), /fake payments are not allowed/);
});
