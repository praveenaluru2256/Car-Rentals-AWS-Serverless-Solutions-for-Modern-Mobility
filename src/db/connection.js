const mongoose = require("mongoose");
const User = require("../models/userModel");
const Car = require("../models/carModel");
const Booking = require("../models/bookingModel");

/** Connects and builds the indexes, so the API never serves traffic without its unique constraints. */
async function connectDb(uri) {
  mongoose.set("sanitizeFilter", true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await Promise.all([User.init(), Car.init(), Booking.init()]);
  return mongoose.connection;
}

const isDbReady = () => mongoose.connection.readyState === 1;
const disconnectDb = () => mongoose.disconnect();

module.exports = { connectDb, disconnectDb, isDbReady };
