const mongoose = require("mongoose");

const BOOKING_STATUS = Object.freeze({
  PENDING: "pending", // slot held, payment result not recorded yet
  CONFIRMED: "confirmed", // paid
  CANCELLED: "cancelled", // payment failed or never happened, slot released
});

const bookingSchema = new mongoose.Schema(
  {
    car: { type: mongoose.Schema.Types.ObjectId, ref: "cars", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "users", required: true },
    bookedTimeSlots: {
      from: { type: Date, required: true },
      to: { type: Date, required: true },
    },
    totalMins: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    currency: { type: String, required: true },
    transactionId: { type: String },
    driverRequired: { type: Boolean, default: false },
    address: { type: String },
    status: { type: String, enum: Object.values(BOOKING_STATUS), default: BOOKING_STATUS.PENDING },
    cancelReason: { type: String },
    idempotencyKey: { type: String },
  },
  { timestamps: true }
);

bookingSchema.index({ user: 1, createdAt: -1 });
bookingSchema.index({ status: 1, createdAt: 1 });
bookingSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);

const Booking = mongoose.model("bookings", bookingSchema);
Booking.STATUS = BOOKING_STATUS;
module.exports = Booking;
