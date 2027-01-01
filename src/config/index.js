const { z } = require("zod");

const list = z
  .string()
  .default("")
  .transform((value) => value.split(",").map((item) => item.trim()).filter(Boolean));

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(0).max(65535).default(8000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "must be a mongodb:// or mongodb+srv:// URI"),
    JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
    JWT_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    CORS_ORIGINS: list,
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
    PAYMENT_PROVIDER: z.enum(["stripe", "fake"]).default("stripe"),
    STRIPE_SECRET_KEY: z.string().optional(),
    CURRENCY: z.string().length(3).toLowerCase().default("usd"),
    DRIVER_RATE_PER_HOUR: z.coerce.number().min(0).default(0),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENT_PROVIDER === "stripe" && !env.STRIPE_SECRET_KEY) {
      ctx.addIssue({ code: "custom", path: ["STRIPE_SECRET_KEY"], message: "is required when PAYMENT_PROVIDER=stripe" });
    }
    if (env.NODE_ENV === "production" && env.PAYMENT_PROVIDER === "fake") {
      ctx.addIssue({ code: "custom", path: ["PAYMENT_PROVIDER"], message: "fake payments are not allowed in production" });
    }
  });

/** Validates the environment once, at startup, and reports every problem together. */
function loadConfig(env = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid configuration:\n${problems.join("\n")}`);
  }
  return Object.freeze(result.data);
}

module.exports = { loadConfig };
