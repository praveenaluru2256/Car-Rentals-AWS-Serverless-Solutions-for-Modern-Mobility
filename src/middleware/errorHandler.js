const { AppError } = require("../utils/errors");

const notFound = (req, res, next) => next(new AppError(404, "NOT_FOUND", "No such endpoint"));

// Express recognises an error handler by its four parameters.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let error = err;
  if (!(err instanceof AppError)) {
    // Body-parser errors (bad JSON, body too large) carry a 4xx status.
    error =
      err.status >= 400 && err.status < 500
        ? new AppError(err.status, "BAD_REQUEST", "The request body could not be read")
        : new AppError(500, "INTERNAL_ERROR", "Something went wrong");
  }
  if (error.status === 500) req.log.error({ err }, "unhandled error");
  res.status(error.status).json({
    error: { code: error.code, message: error.message, details: error.details, requestId: req.id },
  });
}

module.exports = { errorHandler, notFound };
