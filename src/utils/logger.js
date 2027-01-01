const pino = require("pino");

/** JSON logs to stdout. On ECS the awslogs driver sends them to CloudWatch unchanged. */
function createLogger(level = "info", destination) {
  return pino(
    {
      level,
      base: { service: "car-rental-api" },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: { paths: ["req.headers.authorization", "req.headers.cookie"], censor: "[redacted]" },
    },
    destination
  );
}

module.exports = { createLogger };
