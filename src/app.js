const { randomUUID } = require("node:crypto");
const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const { pinoHttp } = require("pino-http");
const { isDbReady } = require("./db/connection");
const { createAuth } = require("./middleware/auth");
const { errorHandler, notFound } = require("./middleware/errorHandler");
const { createBookingsRouter } = require("./routes/bookingsRoutes");
const { createCarsRouter } = require("./routes/carsRoutes");
const { createUsersRouter } = require("./routes/usersRoutes");
const { createBookingService } = require("./services/bookingService");

/** Builds the app from its dependencies, without opening a port, so tests can use it directly. */
function createApp({ config, payments, logger }) {
  const app = express();
  app.set("trust proxy", config.TRUST_PROXY_HOPS);

  app.get("/health/live", (req, res) => res.json({ status: "ok" }));
  app.get("/health/ready", (req, res) => {
    const ready = isDbReady();
    res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "database unavailable" });
  });

  app.use(pinoHttp({ logger, genReqId: () => randomUUID() }));
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGINS }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/hello", (req, res) => res.send("Hello!"));

  const auth = createAuth(config);
  const bookingService = createBookingService({ payments, config, logger });
  const cars = createCarsRouter({ auth });
  const bookings = createBookingsRouter({ auth, bookingService });

  app.use("/api/cars", cars);
  app.use("/api/users", createUsersRouter({ config }));
  app.use("/api/bookings", bookings);
  // The original UI used relative URLs on these pages, so the coursework API answered here too.
  app.use(["/booking/api/cars", "/editcar/api/cars"], cars);
  app.use("/booking/api/bookings", bookings);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
