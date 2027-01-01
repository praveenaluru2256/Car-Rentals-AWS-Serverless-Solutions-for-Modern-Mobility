const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { connectDb, disconnectDb } = require("../../src/db/connection");
const Booking = require("../../src/models/bookingModel");
const Car = require("../../src/models/carModel");
const User = require("../../src/models/userModel");
const { createFakeGateway } = require("../../src/services/paymentGateway");
const { createUser } = require("../../src/services/userService");
const { createLogger } = require("../../src/utils/logger");

const BASE_URI = process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017";
const PASSWORD = "correct-horse-battery";
const HOUR = 3_600_000;

/** Starts the real app on a throwaway database. Only the payment provider is replaced. */
async function startHarness(overrides = {}) {
  const config = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: `${BASE_URI}/car_rental_test_${randomUUID().slice(0, 8)}`,
    JWT_SECRET: "test-only-secret-that-is-long-enough-0123",
    PAYMENT_PROVIDER: "fake",
    LOGIN_RATE_LIMIT: "1000",
    DRIVER_RATE_PER_HOUR: "5",
    CORS_ORIGINS: "https://app.example.com",
    ...overrides,
  });
  await connectDb(config.MONGODB_URI);
  const payments = createFakeGateway();
  const logger = createLogger("silent");
  const api = request(createApp({ config, payments, logger }));

  const signIn = async (email, admin = false) => {
    await createUser({ username: email.split("@")[0], email, password: PASSWORD, admin });
    const { body } = await api.post("/api/users/login").send({ email, password: PASSWORD });
    return { Authorization: `Bearer ${body.token}` };
  };

  return {
    api,
    config,
    logger,
    payments,
    signIn,
    async stop() {
      await mongoose.connection.dropDatabase();
      await disconnectDb();
    },
  };
}

const newCar = (fields) =>
  Car.create({ name: "Sedan", image: "sedan.png", capacity: 5, fuelType: "Petrol", rentPerHour: 20, ...fields });

/** A rental starting `start` hours after a fixed point tomorrow. */
function slot(start, hours = 2) {
  const base = Math.ceil(Date.now() / HOUR) * HOUR + 24 * HOUR;
  const at = (offset) => new Date(base + offset * HOUR).toISOString();
  return { from: at(start), to: at(start + hours) };
}

module.exports = { Booking, Car, PASSWORD, User, newCar, slot, startHarness };
