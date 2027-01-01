const createBookingController = ({ bookingService }) => ({
  async bookCar(req, res) {
    const booking = await bookingService.bookCar({
      user: req.user,
      input: req.valid.body,
      idempotencyKey: req.valid.headers["idempotency-key"],
    });
    res.status(201).json({ message: "Your booking is successful", booking });
  },
  async getAllBookings(req, res) {
    res.json(await bookingService.listBookings({ ...req.valid.query, withUser: true }));
  },
  async getMyBookings(req, res) {
    res.json(await bookingService.listBookings({ ...req.valid.query, filter: { user: req.user._id } }));
  },
});

module.exports = { createBookingController };
