const { createApp } = require("./app");
const { loadConfig } = require("./config");
const { connectDb, disconnectDb } = require("./db/connection");
const { createPaymentGateway } = require("./services/paymentGateway");
const { createLogger } = require("./utils/logger");

const SHUTDOWN_LIMIT_MS = 25_000; // ECS sends SIGKILL 30 seconds after SIGTERM

async function main() {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  await connectDb(config.MONGODB_URI);

  const app = createApp({ config, logger, payments: createPaymentGateway(config) });
  const server = app.listen(config.PORT, (error) => {
    if (error) throw error;
    logger.info({ port: server.address().port }, "server started");
  });
  // Longer than the load balancer's 60-second idle timeout, which avoids stray 502 responses.
  server.keepAliveTimeout = 65_000;

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, "shutting down");
    setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref();
    server.close(async () => {
      await disconnectDb();
      logger.info("stopped");
      process.exit(0);
    });
    server.closeIdleConnections();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
