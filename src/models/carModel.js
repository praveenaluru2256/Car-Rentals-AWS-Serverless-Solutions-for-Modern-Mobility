const mongoose = require("mongoose");

const slotSchema = new mongoose.Schema(
  {
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "bookings", required: true },
  },
  { _id: false }
);

const carSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    image: { type: String, required: true },
    capacity: { type: Number, required: true },
    fuelType: { type: String, required: true },
    // Kept on the car document on purpose: one atomic update can check and reserve a slot.
    bookedTimeSlots: [slotSchema],
    rentPerHour: { type: Number, required: true },
    // Cars are retired, not removed, so past bookings can still show which car was rented.
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("cars", carSchema);
