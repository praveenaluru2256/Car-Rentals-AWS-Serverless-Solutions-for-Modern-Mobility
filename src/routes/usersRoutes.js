const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createUserController } = require("../controllers/userController");
const { validate } = require("../middleware/validate");
const { AppError } = require("../utils/errors");
const schemas = require("./schemas");

function createUsersRouter({ config }) {
  const router = express.Router();
  const controller = createUserController({ config });
  const limiter = () =>
    rateLimit({
      windowMs: 15 * 60_000,
      limit: config.LOGIN_RATE_LIMIT,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (req, res, next) => next(new AppError(429, "TOO_MANY_ATTEMPTS", "Too many attempts, try again later")),
    });
  router.post("/login", limiter(), validate({ body: schemas.login }), controller.login);
  router.post("/register", limiter(), validate({ body: schemas.register }), controller.register);
  return router;
}

module.exports = { createUsersRouter };
