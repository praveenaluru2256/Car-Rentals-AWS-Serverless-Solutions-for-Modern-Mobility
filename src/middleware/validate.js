const { AppError } = require("../utils/errors");

/** Parses body, query or headers with a zod schema. Handlers read only the parsed result, req.valid. */
const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  const details = [];
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) req.valid[part] = result.data;
    else details.push(...result.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })));
  }
  if (details.length) throw new AppError(400, "VALIDATION_FAILED", "The request is not valid", details);
  next();
};

module.exports = { validate };
