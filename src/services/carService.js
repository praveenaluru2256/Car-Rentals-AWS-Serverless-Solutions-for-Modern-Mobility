const mongoose = require("mongoose");
const Car = require("../models/carModel");
const { AppError } = require("../utils/errors");

const notFound = () => new AppError(404, "CAR_NOT_FOUND", "Car not found");

/** Matches cars with no slot that overlaps [from, to). Back-to-back rentals are allowed. */
const slotIsFree = (from, to) =>
  mongoose.trusted({ $not: { $elemMatch: { from: { $lt: to }, to: { $gt: from } } } });

/** Public view: customers can see when a car is taken, not whose booking it is. */
const PUBLIC_FIELDS = "-bookedTimeSlots.booking -deletedAt";

async function listCars({ from, to } = {}) {
  const filter = { deletedAt: null };
  if (from && to) filter.bookedTimeSlots = slotIsFree(from, to);
  return Car.find(filter).select(PUBLIC_FIELDS).sort({ name: 1, _id: 1 });
}

const addCar = (fields) => Car.create(fields);

async function editCar({ _id, ...fields }) {
  const car = await Car.findOneAndUpdate({ _id, deletedAt: null }, { $set: fields }, { returnDocument: "after" });
  if (!car) throw notFound();
  return car;
}

async function deleteCar(id) {
  const now = new Date();
  const upcoming = { $elemMatch: { to: { $gt: now } } };
  const retired = await Car.findOneAndUpdate(
    { _id: id, deletedAt: null, bookedTimeSlots: mongoose.trusted({ $not: upcoming }) },
    { $set: { deletedAt: now } }
  );
  if (retired) return;
  if (await Car.exists({ _id: id, deletedAt: null })) {
    throw new AppError(409, "CAR_HAS_BOOKINGS", "The car has current or upcoming bookings");
  }
  throw notFound();
}

module.exports = { addCar, deleteCar, editCar, listCars, slotIsFree };
