const express = require("express");
const { createBookingController } = require("../controllers/bookingController");
const { validate } = require("../middleware/validate");
const schemas = require("./schemas");

function createBookingsRouter({ auth, bookingService }) {
  const router = express.Router();
  const controller = createBookingController({ bookingService });
  router.post(
    "/bookcar",
    auth.requireUser,
    validate({ body: schemas.booking, headers: schemas.bookingHeaders }),
    controller.bookCar
  );
  router.get("/getallbookings", auth.requireAdmin, validate({ query: schemas.paging }), controller.getAllBookings);
  router.get("/mybookings", auth.requireUser, validate({ query: schemas.paging }), controller.getMyBookings);
  return router;
}

module.exports = { createBookingsRouter };
