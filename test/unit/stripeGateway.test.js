const assert = require("node:assert/strict");
const http = require("node:http");
const { after, before, beforeEach, test } = require("node:test");
const {
  PaymentRejectedError,
  PaymentUnknownError,
  createStripeGateway,
} = require("../../src/services/paymentGateway");

// The real Stripe SDK talks to a local HTTP server, which checks what goes over the wire.
let server;
let gateway;
let calls;
let replies;

before(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const url = new URL(req.url, "http://localhost");
      calls.push({
        path: url.pathname,
        params: Object.fromEntries(new URLSearchParams(raw || url.search)),
        idempotencyKey: req.headers["idempotency-key"],
      });
      const { status, body } = replies.shift();
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  gateway = createStripeGateway({
    secretKey: "test-key",
    clientOptions: { host: "127.0.0.1", port: server.address().port, protocol: "http", maxNetworkRetries: 0 },
  });
});

after(() => {
  server.closeAllConnections();
  server.close();
});

beforeEach(() => {
  calls = [];
  replies = [];
});

const payment = { bookingId: "b1", amountMinor: 4000, currency: "usd", token: "tok_visa", email: "a@example.com" };
const method = { status: 200, body: { id: "pm_1", object: "payment_method" } };
const failure = (status, type) => ({ status, body: { error: { type, message: "No" } } });

test("sends the booking amount with a key tied to the booking", async () => {
  replies = [method, { status: 200, body: { id: "pi_1", status: "succeeded" } }];
  assert.deepEqual(await gateway.charge(payment), { transactionId: "pi_1" });
  assert.equal(calls[0].path, "/v1/payment_methods");
  assert.equal(calls[0].params["card[token]"], "tok_visa");
  assert.equal(calls[1].path, "/v1/payment_intents");
  assert.equal(calls[1].params.amount, "4000");
  assert.equal(calls[1].params.payment_method, "pm_1");
  assert.equal(calls[1].params["metadata[bookingId]"], "b1");
  assert.equal(calls[1].idempotencyKey, "booking-b1");
});

test("a declined card is a definite rejection", async () => {
  replies = [method, failure(402, "card_error")];
  await assert.rejects(gateway.charge(payment), (error) => error instanceof PaymentRejectedError && error.declined);
});

test("a bad request is a definite rejection, but not a decline", async () => {
  replies = [method, failure(400, "invalid_request_error")];
  await assert.rejects(gateway.charge(payment), (error) => error instanceof PaymentRejectedError && !error.declined);
});

test("a failure before the charge is sent is a definite rejection", async () => {
  replies = [failure(500, "api_error")];
  await assert.rejects(gateway.charge(payment), PaymentRejectedError);
  assert.equal(calls.length, 1);
});

test("a provider outage or an unfinished payment leaves the result unknown", async () => {
  replies = [method, failure(500, "api_error")];
  await assert.rejects(gateway.charge(payment), PaymentUnknownError);
  replies = [method, { status: 200, body: { id: "pi_2", status: "processing" } }];
  await assert.rejects(gateway.charge(payment), PaymentUnknownError);
});

test("finds an earlier payment by booking id", async () => {
  const search = (data) => ({ status: 200, body: { object: "search_result", data } });
  replies = [search([{ id: "pi_1", status: "succeeded" }]), search([]), search([{ id: "pi_3", status: "processing" }])];
  assert.deepEqual(await gateway.findPayment("b1"), { state: "paid", transactionId: "pi_1" });
  assert.equal(calls[0].params.query, "metadata['bookingId']:'b1'");
  assert.deepEqual(await gateway.findPayment("b1"), { state: "none" });
  assert.deepEqual(await gateway.findPayment("b1"), { state: "processing" });
});

test("refunds the payment", async () => {
  replies = [{ status: 200, body: { id: "re_1" } }];
  await gateway.refund({ transactionId: "pi_1", bookingId: "b1" });
  assert.equal(calls[0].path, "/v1/refunds");
  assert.equal(calls[0].params.payment_intent, "pi_1");
});
