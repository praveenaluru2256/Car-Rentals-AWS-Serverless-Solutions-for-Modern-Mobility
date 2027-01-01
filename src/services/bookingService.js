const mongoose = require("mongoose");
const Booking = require("../models/bookingModel");
const Car = require("../models/carModel");
const { AppError } = require("../utils/errors");
const { quote } = require("./pricingService");
const { PaymentRejectedError, PaymentUnknownError } = require("./paymentGateway");
const { slotIsFree } = require("./carService");

const { PENDING, CONFIRMED, CANCELLED } = Booking.STATUS;
const DUPLICATE_KEY = 11000;

/**
 * Booking flow: hold the slot, take the payment, confirm.
 * Every step is safe to repeat, and a booking left half-way is finished by reconcile().
 */
function createBookingService({ payments, config, logger }) {
  async function reserveSlot(carId, slot) {
    // Drops finished rentals so the embedded array stays small.
    await Car.updateOne({ _id: carId }, { $pull: { bookedTimeSlots: { to: mongoose.trusted({ $lt: new Date() }) } } });
    // The overlap check and the write are one atomic operation: of two rival requests, only one matches.
    return Car.findOneAndUpdate(
      { _id: carId, deletedAt: null, bookedTimeSlots: slotIsFree(slot.from, slot.to) },
      { $push: { bookedTimeSlots: slot } }
    );
  }

  const releaseSlot = (booking) =>
    Car.updateOne({ _id: booking.car }, { $pull: { bookedTimeSlots: { booking: booking._id } } });

  const confirm = (bookingId, transactionId) =>
    Booking.findOneAndUpdate(
      { _id: bookingId, status: PENDING },
      { $set: { status: CONFIRMED, transactionId } },
      { returnDocument: "after" }
    );

  async function cancel(booking, reason) {
    const cancelled = await Booking.findOneAndUpdate(
      { _id: booking._id, status: PENDING },
      { $set: { status: CANCELLED, cancelReason: reason } }
    );
    if (cancelled) await releaseSlot(booking);
    return Boolean(cancelled);
  }

  async function createPending(fields) {
    try {
      return { booking: await Booking.create(fields) };
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
      return { existing: await Booking.findOne({ user: fields.user, idempotencyKey: fields.idempotencyKey }) };
    }
  }

  function replay(existing, requested) {
    const sameRequest =
      existing &&
      existing.car.equals(requested.car) &&
      existing.bookedTimeSlots.from.getTime() === requested.bookedTimeSlots.from.getTime() &&
      existing.bookedTimeSlots.to.getTime() === requested.bookedTimeSlots.to.getTime() &&
      existing.driverRequired === requested.driverRequired;
    if (sameRequest && existing.status === CONFIRMED) return existing;
    if (sameRequest && existing.status === PENDING) {
      throw new AppError(409, "BOOKING_IN_PROGRESS", "This booking is still being processed", { bookingId: existing._id });
    }
    throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "Use a new Idempotency-Key for a new booking attempt");
  }

  async function bookCar({ user, input, idempotencyKey }) {
    const car = await Car.findOne({ _id: input.car, deletedAt: null });
    if (!car) throw new AppError(404, "CAR_NOT_FOUND", "Car not found");

    const { from, to } = input.bookedTimeSlots;
    const price = quote({
      from,
      to,
      rentPerHour: car.rentPerHour,
      driverRequired: input.driverRequired,
      driverRatePerHour: config.DRIVER_RATE_PER_HOUR,
    });

    const fields = {
      car: car._id,
      user: user._id,
      bookedTimeSlots: { from, to },
      totalMins: price.totalMins,
      totalAmount: price.totalAmount,
      currency: config.CURRENCY,
      driverRequired: input.driverRequired,
      address: input.address,
      idempotencyKey,
    };
    if (idempotencyKey) {
      const earlier = await Booking.findOne({ user: user._id, idempotencyKey });
      if (earlier) return replay(earlier, fields);
    }
    if (input.totalAmount !== undefined && Math.round(input.totalAmount * 100) !== price.amountMinor) {
      throw new AppError(409, "PRICE_CHANGED", "The price shown does not match the current price", {
        totalAmount: price.totalAmount,
        currency: config.CURRENCY,
      });
    }

    const { booking, existing } = await createPending(fields);
    if (!booking) return replay(existing, fields);

    if (!(await reserveSlot(car._id, { from, to, booking: booking._id }))) {
      await Booking.deleteOne({ _id: booking._id, status: PENDING });
      throw new AppError(409, "SLOT_UNAVAILABLE", "The car is already booked for that time");
    }

    let transactionId;
    try {
      ({ transactionId } = await payments.charge({
        bookingId: booking._id.toString(),
        amountMinor: price.amountMinor,
        currency: config.CURRENCY,
        token: input.token.id,
        email: input.token.email ?? user.email,
      }));
    } catch (error) {
      if (error instanceof PaymentRejectedError) {
        await cancel(booking, error.declined ? "payment_declined" : "payment_rejected");
        if (error.declined) throw new AppError(402, "PAYMENT_DECLINED", error.message);
        logger.error({ err: error, bookingId: booking._id }, "payment provider rejected the request");
        throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "The payment could not be processed");
      }
      if (error instanceof PaymentUnknownError) {
        logger.error({ err: error, bookingId: booking._id }, "payment result unknown, left for reconciliation");
        throw new AppError(503, "PAYMENT_UNCONFIRMED", "We are checking your payment. Do not pay again yet.", {
          bookingId: booking._id,
        });
      }
      throw error;
    }

    const confirmed = await confirm(booking._id, transactionId);
    if (confirmed) {
      logger.info({ bookingId: booking._id, carId: car._id, amountMinor: price.amountMinor }, "booking confirmed");
      return confirmed;
    }
    // Reconciliation got there first. Either it confirmed the same payment, or the slot is gone.
    const current = await Booking.findById(booking._id);
    if (current?.status === CONFIRMED) return current;
    await payments.refund({ transactionId, bookingId: booking._id.toString() });
    logger.warn({ bookingId: booking._id }, "payment arrived after the booking expired, refunded");
    throw new AppError(409, "BOOKING_EXPIRED", "The booking expired and the payment was refunded");
  }

  /** Finishes bookings that were interrupted between the hold and the confirmation. */
  async function reconcile({ olderThanMs = 15 * 60_000, now = new Date() } = {}) {
    const result = { confirmed: 0, cancelled: 0, skipped: 0, failed: 0 };
    const stale = Booking.find({
      status: PENDING,
      createdAt: mongoose.trusted({ $lt: new Date(now.getTime() - olderThanMs) }),
    }).cursor();
    for await (const booking of stale) {
      try {
        const payment = await payments.findPayment(booking._id.toString());
        if (payment.state === "processing") result.skipped += 1;
        else if (payment.state === "paid") {
          if (await confirm(booking._id, payment.transactionId)) result.confirmed += 1;
        } else if (await cancel(booking, "payment_not_found")) result.cancelled += 1;
      } catch (error) {
        result.failed += 1;
        logger.error({ err: error, bookingId: booking._id }, "could not reconcile booking");
      }
    }
    logger.info(result, "reconciliation finished");
    return result;
  }

  async function listBookings({ filter = {}, page, limit, withUser = false }) {
    const query = Booking.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-idempotencyKey")
      .populate("car", "-bookedTimeSlots");
    if (withUser) query.populate("user");
    const [items, total] = await Promise.all([query, Booking.countDocuments(filter)]);
    return { items, page, limit, total };
  }

  return { bookCar, reconcile, listBookings };
}

module.exports = { createBookingService };
