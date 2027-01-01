const { loadConfig } = require("../src/config");
const { connectDb, disconnectDb } = require("../src/db/connection");
const { createLogger } = require("../src/utils/logger");

/** Runs a one-off task with config, logging and a database connection, then closes it. */
async function runWithDb(task) {
  try {
    const config = loadConfig();
    await connectDb(config.MONGODB_URI);
    await task({ config, logger: createLogger(config.LOG_LEVEL) });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDb();
  }
}

module.exports = { runWithDb };
