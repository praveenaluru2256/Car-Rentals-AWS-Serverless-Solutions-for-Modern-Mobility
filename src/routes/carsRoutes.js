const express = require("express");
const carController = require("../controllers/carController");
const { validate } = require("../middleware/validate");
const schemas = require("./schemas");

function createCarsRouter({ auth }) {
  const router = express.Router();
  router.get("/getallcars", validate({ query: schemas.availability }), carController.getAllcars);
  router.post("/addcar", auth.requireAdmin, validate({ body: schemas.newCar }), carController.addCar);
  router.put("/editcar", auth.requireAdmin, validate({ body: schemas.editCar }), carController.editCar);
  router.post("/deletecar", auth.requireAdmin, validate({ body: schemas.carId }), carController.deleteCar);
  return router;
}

module.exports = { createCarsRouter };
