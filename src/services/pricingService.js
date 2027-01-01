const MINUTE_MS = 60_000;

/** The price is always worked out here, from the stored hourly rate. Partial minutes round up. */
function quote({ from, to, rentPerHour, driverRequired = false, driverRatePerHour = 0 }) {
  const totalMins = Math.ceil((to.getTime() - from.getTime()) / MINUTE_MS);
  const hourlyRate = rentPerHour + (driverRequired ? driverRatePerHour : 0);
  // Number.EPSILON keeps values such as 1.005 from rounding down through floating-point error.
  const amountMinor = Math.round((totalMins / 60) * hourlyRate * 100 * (1 + Number.EPSILON));
  return { totalMins, amountMinor, totalAmount: amountMinor / 100 };
}

module.exports = { quote };
