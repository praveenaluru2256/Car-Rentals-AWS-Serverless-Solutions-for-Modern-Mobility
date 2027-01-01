const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const jwt = require("jsonwebtoken");
const { PASSWORD, User, startHarness } = require("../helpers/harness");

let h;
before(async () => (h = await startHarness()));
after(() => h.stop());

const person = (email) => ({ username: "Sam", email, password: PASSWORD });

test("registers and logs in without ever returning the password", async () => {
  const created = await h.api.post("/api/users/register").send(person("Sam@Example.com"));
  assert.equal(created.status, 201);
  const login = await h.api.post("/api/users/login").send({ email: "sam@example.com", password: PASSWORD });
  assert.equal(login.status, 200);
  assert.ok(login.body.token);
  assert.doesNotMatch(created.text + login.text, /password/i);
  const stored = await User.findOne({ email: "sam@example.com" }).select("+passwordHash");
  assert.match(stored.passwordHash, /^\$2[aby]\$12\$/);
});

test("nobody can register as an admin", async () => {
  const { body } = await h.api.post("/api/users/register").send({ ...person("eve@example.com"), admin: true });
  assert.equal(body.user.admin, false);
});

test("query operators cannot bypass login", async () => {
  const reply = await h.api.post("/api/users/login").send({ email: { $ne: null }, password: { $ne: null } });
  assert.equal(reply.status, 400);
  assert.equal(reply.body.error.code, "VALIDATION_FAILED");
});

test("wrong password and unknown email give the same answer", async () => {
  await h.api.post("/api/users/register").send(person("known@example.com"));
  for (const email of ["known@example.com", "unknown@example.com"]) {
    const reply = await h.api.post("/api/users/login").send({ email, password: "not-the-password" });
    assert.equal(reply.status, 401);
    assert.equal(reply.body.error.code, "INVALID_CREDENTIALS");
  }
});

test("an email can be registered once, even by simultaneous requests", async () => {
  const replies = await Promise.all(
    [1, 2, 3].map(() => h.api.post("/api/users/register").send(person("twice@example.com")))
  );
  assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409, 409]);
});

test("rejects forged, unsigned and expired tokens", async () => {
  const user = await User.findOne();
  const claims = { subject: user._id.toString(), issuer: "car-rental-api" };
  const tokens = [
    "garbage",
    jwt.sign({}, "another-secret-that-is-long-enough-012345", claims),
    jwt.sign({}, "", { ...claims, algorithm: "none" }),
    jwt.sign({}, h.config.JWT_SECRET, { ...claims, expiresIn: -10 }),
  ];
  for (const token of tokens) {
    const reply = await h.api.get("/api/bookings/mybookings").set("Authorization", `Bearer ${token}`);
    assert.equal(reply.status, 401);
  }
});

test("limits repeated login attempts", async () => {
  const limited = await startLimited();
  const attempt = () => limited.post("/api/users/login").send({ email: "sam@example.com", password: "wrong-one" });
  assert.equal((await attempt()).status, 401);
  assert.equal((await attempt()).status, 401);
  const blocked = await attempt();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, "TOO_MANY_ATTEMPTS");
});

async function startLimited() {
  const request = require("supertest");
  const { createApp } = require("../../src/app");
  return request(createApp({ ...h, config: { ...h.config, LOGIN_RATE_LIMIT: 2 } }));
}
