const { createBookingService } = require("../src/services/bookingService");
const { createPaymentGateway } = require("../src/services/paymentGateway");
const { runWithDb } = require("./runWithDb");

runWithDb(async ({ config, logger }) => {
  const service = createBookingService({ config, logger, payments: createPaymentGateway(config) });
  const { failed } = await service.reconcile();
  if (failed) process.exitCode = 1;
});
