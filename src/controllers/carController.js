const carService = require("../services/carService");

exports.getAllcars = async (req, res) => {
  res.json(await carService.listCars(req.valid.query));
};

exports.addCar = async (req, res) => {
  const car = await carService.addCar(req.valid.body);
  res.status(201).json({ message: "Car added successfully", car });
};

exports.editCar = async (req, res) => {
  const car = await carService.editCar(req.valid.body);
  res.json({ message: "Car details updated successfully", car });
};

exports.deleteCar = async (req, res) => {
  await carService.deleteCar(req.valid.body.carid);
  res.json({ message: "Car deleted successfully" });
};
