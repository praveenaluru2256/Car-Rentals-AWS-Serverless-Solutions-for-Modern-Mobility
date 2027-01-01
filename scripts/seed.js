const Car = require("../src/models/carModel");
const { runWithDb } = require("./runWithDb");

const cars = [
  { name: "Compact Hatchback", image: "https://placehold.co/600x400?text=Hatchback", capacity: 4, fuelType: "Petrol", rentPerHour: 12 },
  { name: "Family Sedan", image: "https://placehold.co/600x400?text=Sedan", capacity: 5, fuelType: "Hybrid", rentPerHour: 18.5 },
  { name: "Seven-Seat SUV", image: "https://placehold.co/600x400?text=SUV", capacity: 7, fuelType: "Diesel", rentPerHour: 27 },
];

runWithDb(async ({ config }) => {
  if (config.NODE_ENV === "production") throw new Error("Sample data is for local use only");
  for (const car of cars) await Car.updateOne({ name: car.name }, { $setOnInsert: car }, { upsert: true });
  console.log(`Sample cars ready: ${cars.length}`);
});
