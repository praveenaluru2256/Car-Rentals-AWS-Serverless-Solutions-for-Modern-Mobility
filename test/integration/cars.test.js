const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const { Car, User, newCar, slot, startHarness } = require("../helpers/harness");

let h;
let admin;
let customer;
const details = { name: "Coupe", image: "coupe.png", capacity: 2, fuelType: "Petrol", rentPerHour: 30 };

before(async () => {
  h = await startHarness();
  admin = await h.signIn("admin@example.com", true);
  customer = await h.signIn("customer@example.com");
});
after(() => h.stop());
beforeEach(() => Car.deleteMany({}));

test("only admins can add, edit or delete cars", async () => {
  const car = await newCar();
  const requests = [
    () => h.api.post("/api/cars/addcar").send(details),
    () => h.api.put("/api/cars/editcar").send({ ...details, _id: car.id }),
    () => h.api.post("/api/cars/deletecar").send({ carid: car.id }),
  ];
  for (const send of requests) {
    assert.equal((await send()).status, 401);
    assert.equal((await send().set(customer)).status, 403);
  }
  assert.equal((await Car.findById(car.id)).name, "Sedan");
});

test("removing admin rights works before the token expires", async () => {
  const temp = await h.signIn("temp@example.com", true);
  await User.updateOne({ email: "temp@example.com" }, { admin: false });
  assert.equal((await h.api.post("/api/cars/addcar").set(temp).send(details)).status, 403);
});

test("an admin can add, edit and delete a car", async () => {
  const added = await h.api.post("/api/cars/addcar").set(admin).send(details);
  assert.equal(added.status, 201);
  const _id = added.body.car._id;
  const edited = await h.api.put("/api/cars/editcar").set(admin).send({ ...details, _id, rentPerHour: 35 });
  assert.equal(edited.body.car.rentPerHour, 35);
  assert.equal((await h.api.post("/api/cars/deletecar").set(admin).send({ carid: _id })).status, 200);
  assert.deepEqual((await h.api.get("/api/cars/getallcars")).body, []);
  assert.equal((await h.api.post("/api/cars/deletecar").set(admin).send({ carid: _id })).status, 404);
  assert.equal((await h.api.put("/api/cars/editcar").set(admin).send({ ...details, _id })).status, 404);
});

test("a car with an upcoming booking cannot be deleted", async () => {
  const car = await newCar();
  const sent = { token: { id: "tok_visa" }, car: car.id, bookedTimeSlots: slot(0) };
  assert.equal((await h.api.post("/api/bookings/bookcar").set(customer).send(sent)).status, 201);
  const reply = await h.api.post("/api/cars/deletecar").set(admin).send({ carid: car.id });
  assert.equal(reply.status, 409);
  assert.equal(reply.body.error.code, "CAR_HAS_BOOKINGS");
});

test("lists the cars that are free for a time range", async () => {
  const busy = await newCar({ name: "Busy" });
  await newCar({ name: "Free" });
  await h.api.post("/api/bookings/bookcar").set(customer)
    .send({ token: { id: "tok_visa" }, car: busy.id, bookedTimeSlots: slot(0) });
  const names = async (query) => (await h.api.get("/api/cars/getallcars").query(query)).body.map((c) => c.name);
  assert.deepEqual(await names({}), ["Busy", "Free"]);
  assert.deepEqual(await names(slot(1)), ["Free"]);
  assert.deepEqual(await names(slot(2)), ["Busy", "Free"]);
  assert.equal((await h.api.get("/api/cars/getallcars").query({ from: slot(0).from })).status, 400);
});

test("the public list does not reveal booking ids", async () => {
  const car = await newCar();
  await h.api.post("/api/bookings/bookcar").set(customer)
    .send({ token: { id: "tok_visa" }, car: car.id, bookedTimeSlots: slot(0) });
  const [listed] = (await h.api.get("/api/cars/getallcars")).body;
  assert.deepEqual(Object.keys(listed.bookedTimeSlots[0]).sort(), ["from", "to"]);
});
