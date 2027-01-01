const Stripe = require("stripe");

/** The provider gave a definite "no": no money moved, so the slot can be released. */
class PaymentRejectedError extends Error {
  constructor(message, { declined, cause }) {
    super(message, { cause });
    this.name = "PaymentRejectedError";
    this.declined = declined;
  }
}

/** The result is unknown (timeout, provider outage). Money may have moved, so nothing is released. */
class PaymentUnknownError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "PaymentUnknownError";
  }
}

function createStripeGateway({ secretKey, clientOptions = {} }) {
  const stripe = new Stripe(secretKey, { timeout: 20_000, maxNetworkRetries: 2, ...clientOptions });
  const definite = [
    Stripe.errors.StripeCardError,
    Stripe.errors.StripeInvalidRequestError,
    Stripe.errors.StripeAuthenticationError,
    Stripe.errors.StripePermissionError,
  ];
  const rejected = (error) =>
    error instanceof Stripe.errors.StripeCardError
      ? new PaymentRejectedError(error.message, { declined: true, cause: error })
      : new PaymentRejectedError("The payment request was rejected", { declined: false, cause: error });

  return {
    async charge({ bookingId, amountMinor, currency, token, email }) {
      // No money moves in this step, so any failure here is a definite "no".
      let method;
      try {
        method = await stripe.paymentMethods.create({ type: "card", card: { token } });
      } catch (error) {
        throw rejected(error);
      }

      let intent;
      try {
        intent = await stripe.paymentIntents.create(
          {
            amount: amountMinor,
            currency,
            confirm: true,
            payment_method: method.id,
            payment_method_types: ["card"],
            error_on_requires_action: true,
            receipt_email: email,
            description: `Car rental booking ${bookingId}`,
            metadata: { bookingId },
          },
          // Tied to the booking, so a network retry can never charge twice.
          { idempotencyKey: `booking-${bookingId}` }
        );
      } catch (error) {
        if (definite.some((type) => error instanceof type)) throw rejected(error);
        throw new PaymentUnknownError("The payment result is unknown", { cause: error });
      }
      if (intent.status !== "succeeded") {
        throw new PaymentUnknownError(`Payment is in state ${intent.status}`);
      }
      return { transactionId: intent.id };
    },

    async findPayment(bookingId) {
      const { data } = await stripe.paymentIntents.search({ query: `metadata['bookingId']:'${bookingId}'` });
      if (data.some((intent) => intent.status === "processing")) return { state: "processing" };
      const paid = data.find((intent) => intent.status === "succeeded");
      return paid ? { state: "paid", transactionId: paid.id } : { state: "none" };
    },

    async refund({ transactionId, bookingId }) {
      await stripe.refunds.create({ payment_intent: transactionId }, { idempotencyKey: `refund-${bookingId}` });
    },
  };
}

/**
 * In-memory stand-in for local development and tests. Config refuses to start it in production.
 * Tokens: tok_chargeDeclined is refused, tok_timeout is charged but the reply is lost.
 */
function createFakeGateway() {
  const payments = new Map();
  const refunds = [];
  return {
    payments,
    refunds,
    async charge({ bookingId, amountMinor, currency, token }) {
      const id = String(bookingId);
      if (token === "tok_chargeDeclined") {
        throw new PaymentRejectedError("Your card was declined.", { declined: true });
      }
      if (!payments.has(id)) payments.set(id, { transactionId: `fake_${id}`, amountMinor, currency });
      if (token === "tok_timeout") throw new PaymentUnknownError("The payment result is unknown");
      return { transactionId: payments.get(id).transactionId };
    },
    async findPayment(bookingId) {
      const payment = payments.get(String(bookingId));
      return payment ? { state: "paid", transactionId: payment.transactionId } : { state: "none" };
    },
    async refund({ transactionId }) {
      refunds.push(transactionId);
    },
  };
}

function createPaymentGateway(config) {
  return config.PAYMENT_PROVIDER === "fake"
    ? createFakeGateway()
    : createStripeGateway({ secretKey: config.STRIPE_SECRET_KEY });
}

module.exports = {
  PaymentRejectedError,
  PaymentUnknownError,
  createFakeGateway,
  createPaymentGateway,
  createStripeGateway,
};
